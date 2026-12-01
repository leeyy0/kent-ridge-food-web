import { DurableObject } from 'cloudflare:workers';
import { BotObjectCore } from './bot.mjs';
import { createGateway } from './http.mjs';

export class WerewolfBot extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.bot = new BotObjectCore(ctx, env);
  }
  fetch(request) { return this.bot.fetch(request); }
  alarm() { return this.bot.alarm(); }
}

export default createGateway();
