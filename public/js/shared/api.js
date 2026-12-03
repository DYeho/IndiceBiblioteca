/**
 * The only module that talks to the backend (SPEC-000 §9.5).
 * Sends and receives JSON with the session cookie, understands the response format of §4.7 and,
 * on a 401 inside the administration area, redirects to /login.html. login.html does not redirect.
 */

export class ApiError extends Error {
  constructor({ status, code, message, fields = {} }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function isAdminArea() {
  return window.location.pathname.toLowerCase().startsWith('/admin');
}

/**
 * `body` is sent as JSON, except a FormData: then the browser sets Content-Type with the form boundary
 * (it must not be set here). `signal` (AbortSignal) lets the caller cancel the request; the rejection
 * is an ApiError with code 'ABORTED'. With `withMeta: true` the result is `{ data, meta }`.
 */
export async function request(path, { method = 'GET', body, signal, withMeta = false } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = { Accept: 'application/json' };
  if (!isForm) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError({ status: 0, code: 'ABORTED', message: 'La solicitud se canceló.' });
    }
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'No se pudo conectar con el servidor. Inténtelo de nuevo.',
    });
  }

  if (response.status === 204) return withMeta ? { data: null, meta: null } : null;

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const detail = payload?.error ?? {};
    if (response.status === 401 && isAdminArea()) window.location.assign('/login.html');
    throw new ApiError({
      status: response.status,
      code: detail.code ?? 'UNKNOWN_ERROR',
      message: detail.message ?? 'Ocurrió un error inesperado.',
      fields: detail.fields ?? {},
    });
  }

  if (withMeta) return { data: payload?.data ?? null, meta: payload?.meta ?? null };
  return payload?.data ?? null;
}
