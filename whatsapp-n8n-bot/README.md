# WhatsApp FAQ and order bot — Kedai Runcit Pak Ali

A self-hosted n8n workflow for a fictional neighbourhood grocer in Kajang. Customers write in English, Bahasa Malaysia or Mandarin. The bot answers opening hours, the address and the price list, and takes a simple grocery order. Orders are appended to Google Sheets and the owner gets a WhatsApp alert.

The shop, the prices and the phone numbers are invented. Nothing in this folder is a real customer's data.

![Flow from the customer through n8n to a reply, a sheet row and an owner alert](docs/flow.svg)

## Problem

Pak Ali's shop closes at 9pm, but WhatsApp messages keep arriving. He wants a first reply that is right in the customer's language, a written order he can see in a spreadsheet, and a ping on his own phone. He does not want the bot to invent a price.

## How it works

Two webhooks share the path `pak-ali-whatsapp`.

1. **GET** is Meta's callback check. The workflow compares `hub.verify_token` with `WHATSAPP_VERIFY_TOKEN` and returns `hub.challenge` as plain text.
2. **POST** is a customer message or a delivery status. The first step answers HTTP 200, so Meta does not retry while a spreadsheet or a model call is still running.
3. A Code node reads the text. Chinese characters select Mandarin. A short list of Bahasa Malaysia words selects BM. Anything else is English.
4. Hours, location and price-list questions get a reply from `data/catalog.json`. A quantity next to a known product becomes an order. The number written immediately before the product, or `x2` immediately after it, is the quantity. The pack size inside a name such as "5kg" is not a quantity.
5. An order confirmation is sent first. The row is then appended to a sheet named `Orders`, and the owner is alerted if `OWNER_WHATSAPP_E164` is set. The sheet and the owner message are in English so the log stays one language. The customer reply is in their language.
6. Any other question goes to an OpenAI-compatible chat completion. The system prompt is the FAQ and the price list, and it tells the model not to invent facts. If the call fails, the customer gets a short fallback in their language.

The routing rules live in `lib/bot-logic.js`. `scripts/build-workflow.js` copies them into the Code nodes, so the file you import does not need this repository at runtime.

Line totals are rounded to the nearest sen, then added. Two packs of rice at RM 28.90 and one bottle of oil at RM 16.50 come to RM 74.30.

## What you need for a live demo

| Piece | Why |
| --- | --- |
| Meta app with the WhatsApp Business Cloud API | Webhook and send calls |
| A public HTTPS URL pointing at n8n | Meta will not call localhost |
| Google account, Sheets credential in n8n | The order log |
| Optional model API key | Only the "anything else" branch |

A live send also has Meta's 24-hour customer-care window. Replying to an inbound customer message is inside that window. The owner alert is a separate chat: the owner must have messaged the business number in the last 24 hours, or you replace **Alert owner** with an approved template message. This demo does not check `X-Hub-Signature-256`. Add that check before the workflow is public.

## Setup

1. Copy the environment file and edit the placeholders.

   ```bash
   cp .env.example .env
   ```

2. Start n8n. The image is pinned to `n8nio/n8n:3.5.5`.

   ```bash
   docker compose up
   ```

3. Open `http://localhost:5678`, create the owner account, then import `workflow/kedai-pak-ali-whatsapp.json` from the workflow menu.
4. On **Log order**, attach your Google Sheets credential. The placeholder id `REPLACE_AFTER_IMPORT` is not a secret. It is there so the node asks you to connect an account.
5. Create a spreadsheet and put its id in `GOOGLE_SHEET_ID`. Add a tab named `Orders` with this header row:

   ```text
   timestamp, customer_name, customer_wa, language, items, total_rm, raw_message, status
   ```

6. In the Meta app, set the callback URL to `https://YOUR_HOST/webhook/pak-ali-whatsapp` and the verify token to the same string as `WHATSAPP_VERIFY_TOKEN`. Subscribe to the `messages` field.
7. Publish the workflow in n8n. Test URL and production URL are different. Meta must use the production URL.

`N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is set in `docker-compose.yml` so the nodes can read `$env`.

## Try it without a WhatsApp number

The sample files under `samples/` are fictional Cloud API payloads. From this folder:

```bash
node scripts/simulate.js samples/order-ms.json
node scripts/simulate.js samples/faq-prices-zh.json
node scripts/simulate.js samples/verify-query.json
node --test
```

`simulate.js` prints the reply, and for an order the English line that would be written to the sheet. The verify sample expects `WHATSAPP_VERIFY_TOKEN` to be `replace-with-a-verify-token-you-invent`, which is the placeholder in `.env.example`.

To exercise the imported workflow, open **WhatsApp inbound**, listen for a test event, and POST a sample file to the test URL n8n shows. The response body is `ok`. The reply text is on the **Understand message** node, not in that HTTP response, because the workflow answers Meta before it does the rest of the work.

## Catalog

`data/catalog.json` is the shop in all three languages: hours, address, and seven grocery products with aliases. Prices are demo figures in ringgit, not a claim about any real shop.

## Project layout

| Path | Role |
| --- | --- |
| `workflow/kedai-pak-ali-whatsapp.json` | Import this into n8n |
| `lib/bot-logic.js` | Language, FAQ, orders, verify, LLM text |
| `data/catalog.json` | Shop facts in EN, BM and Mandarin |
| `samples/` | Webhook payloads and the verify query |
| `scripts/simulate.js` | Run one payload locally |
| `scripts/build-workflow.js` | Rebuild the JSON after a logic change |
| `docker-compose.yml` | Local n8n |

After editing the library or the catalog, run `node scripts/build-workflow.js` and commit the JSON. The tests check that the committed file still matches.

## Portfolio write-up

Kedai Runcit Pak Ali is a fictional grocer in Kajang. This n8n workflow is the shop's WhatsApp assistant on the official WhatsApp Business Cloud API. A webhook receives the customer's message and a Graph API call sends the reply. The workflow detects English, Bahasa Malaysia or Mandarin, then answers opening hours, the address and the price list, or turns a short text into a simple order. Orders are appended to Google Sheets and the owner gets a WhatsApp alert with the lines and the ringgit total. Questions outside that script can go to an LLM that is told to use only the FAQ. You can replay the sample payloads before a live number is connected.

## Limits

- One text message per webhook, and one quantity per product. "2 rice and 3 rice" keeps the first quantity.
- Orders only match the aliases in the catalog. A product the shop does not sell is not guessed.
- The keyword list is deliberate and small. "berapa harga beras" is a price answer, not an order. A sentence that is not hours, location, prices or a clear order goes to the LLM branch.
- Group chats are not filtered out.
