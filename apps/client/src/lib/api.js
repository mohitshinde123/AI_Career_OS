const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(message, status, code = 'REQUEST_FAILED') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function readJsonResponse(response, fallbackMessage) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message || fallbackMessage,
      response.status,
      payload?.error?.code || 'REQUEST_FAILED',
    );
  }
  return payload?.data;
}

async function requestFailure(error) {
  if (error?.name === 'AbortError') throw error;
  if (error instanceof ApiError) throw error;
  throw new ApiError('Could not reach the TalentBridge API. Check that the server is running.', 0, 'NETWORK_ERROR');
}

export async function apiRequest(path, { token, method = 'GET', body, signal } = {}) {
  if (!token) {
    throw new ApiError('Your authenticated session is not ready. Please try again.', 401, 'SESSION_NOT_READY');
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    return requestFailure(error);
  }
  return readJsonResponse(response, 'The request could not be completed.');
}

export async function apiUpload(path, { token, formData, signal, method = 'POST' } = {}) {
  if (!token) {
    throw new ApiError('Your authenticated session is not ready. Please try again.', 401, 'SESSION_NOT_READY');
  }
  if (!(formData instanceof FormData)) {
    throw new ApiError('A multipart FormData payload is required.', 400, 'UPLOAD_BODY_REQUIRED');
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal,
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } catch (error) {
    return requestFailure(error);
  }
  return readJsonResponse(response, 'The file could not be uploaded.');
}

export async function deleteResume(resumeId, { token, signal } = {}) {
  if (!resumeId) {
    throw new ApiError('A resume ID is required.', 400, 'RESUME_ID_REQUIRED');
  }
  return apiRequest(`/resumes/${encodeURIComponent(resumeId)}`, {
    token,
    method: 'DELETE',
    signal,
  });
}

function filenameFromDisposition(response, fallback) {
  const disposition = response.headers.get('content-disposition') || '';
  return disposition.match(/filename="?([^";]+)"?/i)?.[1] || fallback;
}

async function readPdfResponse(response, fallbackFilename) {
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(
      payload?.error?.message || 'The PDF could not be generated.',
      response.status,
      payload?.error?.code || 'PDF_DOWNLOAD_FAILED',
    );
  }
  const blob = await response.blob();
  if (!blob.size || !/^application\/pdf(?:;|$)/i.test(blob.type || '')) {
    throw new ApiError('The server did not return a valid PDF document.', 502, 'INVALID_PDF_RESPONSE');
  }
  return { blob, filename: filenameFromDisposition(response, fallbackFilename) };
}

export async function apiDownload(path, { token, signal } = {}) {
  if (!token) {
    throw new ApiError('Your authenticated session is not ready. Please try again.', 401, 'SESSION_NOT_READY');
  }
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'GET',
      signal,
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    return requestFailure(error);
  }
  return readPdfResponse(response, 'talentbridge-resume.pdf');
}

export async function apiDownloadPost(path, { token, body, signal } = {}) {
  if (!token) {
    throw new ApiError('Your authenticated session is not ready. Please try again.', 401, 'SESSION_NOT_READY');
  }
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body || {}),
    });
  } catch (error) {
    return requestFailure(error);
  }
  return readPdfResponse(response, 'talentbridge-cover-letter.pdf');
}
