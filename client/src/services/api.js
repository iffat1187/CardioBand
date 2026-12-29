const TOKEN_KEY = "cardioband.login";

export class ApiError extends Error {
  constructor({ code, message, fields = {} }) {
    super(message);
    Object.assign(this, { code, fields });
  }
}

export function readLogin() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY));
  } catch {
    return null;
  }
}

export function writeLogin(login) {
  if (login) localStorage.setItem(TOKEN_KEY, JSON.stringify(login));
  else localStorage.removeItem(TOKEN_KEY);
}

let onLoginExpired = () => {};
export function setLoginExpiredHandler(handler) {
  onLoginExpired = handler;
}

export async function api(method, path, body) {
  const token = readLogin()?.token;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError({ code: "OFFLINE", message: "The server cannot be reached. Check that it is running." });
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  const error = new ApiError(data?.error ?? { code: "OFFLINE", message: "The server cannot be reached. Check that it is running." });
  if (error.code === "LOGIN_REQUIRED") onLoginExpired();
  throw error;
}
