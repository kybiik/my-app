# TaskFlow REST API

У `taskflow-api` виконайте `npm install` і `npm run dev`. Із кореня TaskFlow можна використати вже встановлений Wrangler командою `npx wrangler dev --config taskflow-api/wrangler.jsonc`. Worker слухає `127.0.0.1:8787`.

У корені TaskFlow запустіть `npm install` і `npm run dev -- --port 5173 --strictPort`. У консолі Chrome на сторінці TaskFlow виконайте `const api = await import('/src/services/taskflowApi.js')`, а потім `await api.getHealth()`. Змінна `VITE_TASKFLOW_API_URL` задає базову адресу клієнта. Методи приймають `timeoutMs` із типовим значенням 5000 мс.

| Метод | Шлях | Результат 200 |
| --- | --- | --- |
| GET | `/api/health` | `{"status":"ok","service":"taskflow-api"}` |
| GET | `/api/tasks` | `data` і `total` до пагінації. Фільтри `status`, `priority`, `q`, невід’ємні цілі `limit`, `offset` |
| GET | `/api/tasks/1` | Об’єкт `data` із `id: 1` |
| GET | `/api/stats` | `{"total":3,"byStatus":{"todo":1,"progress":1,"done":1}}` |
| POST | `/api/tasks/validate` | `valid: true`, `normalized` і повідомлення |

POST приймає `Content-Type: application/json`, наприклад `{"title":" Перевірити API ","priority":"high"}`. У `normalized` назва стає `"Перевірити API"`, опис є порожнім, статус `todo`, пріоритет `high`. Назва має від 1 до 120 символів, опис до 500. Статуси `todo`, `progress`, `done`. Пріоритети `low`, `medium`, `high`.

Коди помилок: `400` для некоректного JSON або значення, яке не є об’єктом, `404` для невідомого маршруту або ID, `405` для методу поза `Allow`, `422` для помилок полів або фільтрів. JSON-відповіді мають `Cache-Control: no-store`. `OPTIONS` повертає `204` для дозволеного origin і `403` для стороннього. Дозволені `http://localhost:5173` та `http://127.0.0.1:5173`.

Дані демонстраційні. POST перевіряє введення без запису в масив, Pinia чи IndexedDB. `total` завжди показує кількість після фільтрації й до `limit`/`offset`.
