export class DurableObject<TEnv = unknown> {
  protected ctx: any;
  protected env: TEnv;
  constructor(ctx: any, env: TEnv) {
    this.ctx = ctx;
    this.env = env;
  }
}
