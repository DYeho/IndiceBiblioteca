import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * OCR engine (SPEC-003 D-39). This is the ONLY file that uses `tesseract.js`.
 * It knows nothing about HTTP or SQL: it receives one image and returns its text.
 *
 * - A single worker in Spanish, created on first use and reused afterwards.
 * - Language data are local (`@tesseract.js-data/spa`, variant 4.0.0_best_int), with no cache on
 *   disk and no download at run time.
 * - Requests wait their turn: only one image is processed at a time.
 * - Each image has a time limit (60 s). When it runs out, or the engine fails, the worker is
 *   discarded and a new one is created on the next use.
 *
 * The engine contract, also implemented by the simulated engine used in tests (`ocrEngine`):
 *   recognize(image: Buffer): Promise<string>   text of ONE photo, '' when there is none
 *   close(): Promise<void>                      releases the worker (called by server.js on shutdown)
 */

export const OCR_TIMEOUT_MS = 60 * 1000;

const require = createRequire(import.meta.url);

export class OcrTimeoutError extends Error {
  constructor() {
    super('OCR time limit exceeded.');
    this.name = 'OcrTimeoutError';
  }
}

function defaultLangPath() {
  const packageFile = require.resolve('@tesseract.js-data/spa/package.json');
  return join(dirname(packageFile), '4.0.0_best_int');
}

// `tesseract.js` is loaded on first use, so starting the server (or a test that injects a
// simulated engine) does not pay for it.
async function createTesseractWorker({ langPath }) {
  const tesseract = await import('tesseract.js');
  const { createWorker, OEM } = tesseract.default ?? tesseract;
  return createWorker('spa', OEM.LSTM_ONLY, {
    langPath,
    gzip: true,
    cacheMethod: 'none', // without it tesseract.js writes spa.traineddata into the current directory
    // Without an error handler, tesseract.js throws inside the worker message callback when a job
    // fails, which would take the whole server down. The job's own promise is already rejected.
    errorHandler: () => {},
  });
}

/**
 * @param {object} [options]
 * @param {string} [options.langPath] folder with spa.traineddata.gz
 * @param {number} [options.timeoutMs] limit per image
 * @param {Function} [options.createWorker] worker factory (tests only)
 */
export function createOcrService({ langPath = defaultLangPath(), timeoutMs = OCR_TIMEOUT_MS, createWorker = createTesseractWorker } = {}) {
  let workerPromise = null;
  let queue = Promise.resolve();
  let closed = false;
  let rejectInFlight = () => {};

  function getWorker() {
    workerPromise ??= createWorker({ langPath }).catch((error) => {
      workerPromise = null; // the next use tries again
      throw error;
    });
    return workerPromise;
  }

  async function discardWorker() {
    const pending = workerPromise;
    workerPromise = null;
    if (!pending) return;
    try {
      const worker = await pending;
      await worker.terminate();
    } catch {
      // nothing to release
    }
  }

  async function run(image) {
    if (closed) throw new Error('The OCR engine is closed.');

    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new OcrTimeoutError()), timeoutMs);
    });
    const closing = new Promise((_, reject) => {
      rejectInFlight = reject;
    });

    const job = (async () => {
      const worker = await getWorker();
      return worker.recognize(image);
    })();
    job.catch(() => {}); // terminate() never rejects pending jobs: a late result is ignored

    try {
      const result = await Promise.race([job, timeout, closing]);
      return String(result?.data?.text ?? '');
    } catch (error) {
      // Timeout or engine failure: start from a clean worker next time.
      await discardWorker();
      throw error instanceof Error ? error : new Error(String(error));
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    recognize(image) {
      if (!Buffer.isBuffer(image)) return Promise.reject(new TypeError('An image buffer is required.'));
      const result = queue.then(() => run(image));
      queue = result.catch(() => {}); // a failure does not block the requests that are waiting
      return result;
    },

    async close() {
      closed = true;
      rejectInFlight(new Error('The OCR engine is closed.'));
      await discardWorker();
    },
  };
}
