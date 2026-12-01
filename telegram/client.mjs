export function telegramClient(token, fetcher = fetch) {
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token || '')) throw new Error('Configure TELEGRAM_BOT_TOKEN.');
  return { async call(method, parameters = {}) {
    if (!/^[A-Za-z]+$/.test(method)) throw new Error('Invalid Telegram method.');
    let response, data;
    try {
      response = await fetcher(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parameters), signal: AbortSignal.timeout(method === 'getUpdates' ? 40000 : 8000) });
      data = await response.json();
    } catch { throw new Error('Telegram request failed.'); }
    if (!response.ok || !data.ok) {
      // Repeated edits and expired callback acknowledgements are harmless.
      if (data.error_code === 400 && (String(data.description).includes('message is not modified') || method === 'answerCallbackQuery')) return true;
      const error = new Error(`Telegram API error ${Number(data.error_code) || response.status}.`);
      error.permanent = [400, 403].includes(data.error_code);
      error.retryAfter = Number(data.parameters?.retry_after) || undefined;
      throw error;
    }
    return data.result;
  } };
}
