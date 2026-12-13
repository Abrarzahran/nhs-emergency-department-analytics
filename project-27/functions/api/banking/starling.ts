// Cloudflare Pages Function: GET /api/banking/starling
// Holds the Starling personal access token server-side. Secrets are set in the Pages project settings (not in Git):
//   SYNC_API_KEY, STARLING_PAT_PERSONAL, STARLING_PAT_BUSINESS (optional)
import { handleStarling, type StarlingEnv } from '../../../src/banking/starling';

export const onRequest = (ctx: { request: Request; env: StarlingEnv }) => handleStarling(ctx.request, ctx.env);
