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

export async function request(path, { method = 'GET', body, signal, includeMeta = false } = {}) {
  const isForm = body instanceof FormData;
  // Con FormData el navegador pone él mismo el Content-Type (añade el boundary del multipart).
  const headers = isForm
    ? { Accept: 'application/json' }
    : { 'Content-Type': 'application/json', Accept: 'application/json' };
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : (isForm ? body : JSON.stringify(body)),
      signal,
    });
  } catch (error) {
    // Cancelación pedida por la persona: no es un fallo de red.
    if (error?.name === 'AbortError') {
      throw new ApiError({ status: 0, code: 'ABORTED', message: 'La solicitud se canceló.' });
    }
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'No se pudo conectar con el servidor. Inténtelo de nuevo.',
    });
  }

  if (response.status === 204) return null;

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

    const data = payload?.data ?? null;
  return includeMeta ? { data, meta: payload?.meta ?? {} } : data;
}