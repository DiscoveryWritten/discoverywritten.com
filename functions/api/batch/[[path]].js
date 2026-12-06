// Cloudflare Pages Function for /api/batch and /api/batch/*. The logic lives in trade/web. BATCHES is
// an R2 binding set on the Pages project (Settings → Bindings → R2 bucket, variable name BATCHES,
// bucket dw-trade). Unset, every route answers 503 and the page keeps its outbox.
import { handle } from '../../../trade/web/batch-api.mjs';

export const onRequest = ({ request, env }) => handle(request, env.BATCHES);
