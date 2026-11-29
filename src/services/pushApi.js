const API = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000')
  .trim()
  .replace(/\/+$/, '');

const SW_URL = `${import.meta.env.BASE_URL}sw.js`;

async function request(path, token, { method = 'GET', body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`);
  return data;
}

function decodeVapidKey(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function pushSupported() {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function sameKey(subscription, key) {
  const current = subscription.options?.applicationServerKey;
  if (!current) return true; // can't tell, assume it's fine
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}


async function subscribeThisBrowser(token) {
  await navigator.serviceWorker.register(SW_URL);
  const registration = await navigator.serviceWorker.ready;

  const { public_key } = await request('/api/push/public-key');
  const key = decodeVapidKey(public_key);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription, key)) {
    // VAPID key changed on the server, so the old subscription can never receive pushes.
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
  }

  const { keys } = subscription.toJSON();
  await request('/api/push/subscribe', token, {
    method: 'POST',
    body: { endpoint: subscription.endpoint, keys },
  });
}

export async function enablePush(token) {
  if (!pushSupported()) {
    throw new Error('This browser does not support web push.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  await subscribeThisBrowser(token);
}

export async function syncPushSubscription(token) {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  await subscribeThisBrowser(token);
  return true;
}

export async function getBrowserPushState() {
  if (!pushSupported()) {
    return { supported: false, permission: 'unsupported', subscribed: false };
  }

  let subscribed = false;
  try {
    const registration = await navigator.serviceWorker.getRegistration(
      import.meta.env.BASE_URL
    );
    subscribed = !!(await registration?.pushManager.getSubscription());
  } catch {
    // treat as not subscribed
  }

  return { supported: true, permission: Notification.permission, subscribed };
}

export const getPushStatus = (token) => request('/api/push/status', token);

export const sendPushTest = (token) =>
  request('/api/push/test', token, { method: 'POST' });