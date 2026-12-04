// Cloudflare Pages Function for /api/order/*. The logic lives in trade/web so it can move with
// the trade-node restart; this file only binds it. TRADE is an R2 binding set on the Pages
// project (Settings → Bindings → R2 bucket, variable name TRADE, bucket dw-trade).
import { handle } from '../../../trade/web/order-api.mjs';

export const onRequest = ({ request, env }) => handle(request, env.TRADE);
