# TaskFlow D1 CRUD API

## Локальний запуск

З кореня TaskFlow встановіть залежності за допомогою `npm ci`, далі застосуйте міграцію й запустіть обидва процеси:

```sh
npx wrangler d1 migrations apply taskflow-db --config taskflow-api/wrangler.jsonc --local
npx wrangler dev --config taskflow-api/wrangler.jsonc --var D1_LOCAL:true
npm run dev -- --host localhost --port 5173 --strictPort
```

На `http://localhost:5173` відкрийте «Серверні дані». Якщо на Windows використовується IPv6 loopback, додайте `--ip ::1` до `wrangler dev` і задайте `--host ::1` для Vite. У браузері можна використовувати `localhost`. `VITE_API_URL` у `.env.local` перевизначає адресу API, наприклад `http://localhost:8787`.

## API

| Метод | Маршрут | Результат |
| --- | --- | --- |
| GET | `/api/health` | 200, стан D1 та наявність схеми |
| GET | `/api/projects`, `/api/tasks` | 200, список у `data` |
| GET | `/api/projects/:id`, `/api/tasks/:id` | 200, об’єкт у `data` |
| POST | `/api/projects`, `/api/tasks` | 201, створений запис з UUID |
| PUT | `/api/projects/:id`, `/api/tasks/:id` | 200, повністю оновлений запис |
| DELETE | `/api/projects/:id`, `/api/tasks/:id` | 204, порожнє тіло |
| GET | `/api/statistics` | 200, загальна кількість і розподіл за статусами |

Список завдань підтримує `status`, `q`, `limit` від 1 до 100 та `offset` від 0 до 10000. Наприклад, `/api/tasks?status=done&q=D1&limit=10`. `POST` та `PUT` приймають `Content-Type: application/json`. Наприклад, `{"title":"Перевірити D1","status":"todo","priority":"high","projectId":null}`. Помилки повертаються як `{"error":"..."}`. Категорії статусу D1: `todo`, `in_progress`, `done`. `ON DELETE SET NULL` від’єднує завдання від видаленого проєкту. Маршрути `/api/tasks/validate` і `/api/stats` з КП 2.12 працюють із демонстраційним контрактом.

## Хмарний запуск

Застосуйте SQL із `migrations/0001_initial.sql` у новій D1, зв’яжіть її з `DB` через `wrangler.jsonc` і розгорніть `npx wrangler deploy --config taskflow-api/wrangler.jsonc`. Cloudflare Builds використовує цю команду для `taskflow-api`. Приватний ключ залишається у власника і не входить до Git, frontend чи архіву.

Cloudflare приймає до маршрутів D1 лише `Authorization: Bearer` з чинним підписом P-256. Він перевіряє термін і призначення токена з публічним ключем `D1_DEMO_PUBLIC_KEY`. Власник може створити токен на 1 годину:

```sh
node taskflow-api/scripts/demo-token.mjs token tmp/kp213/demo-private.pem
```

Токен вводиться на сторінці «Серверні дані». Форма тримає його в пам’яті до виходу або перезавантаження сторінки. Інші користувачі можуть перевірити `/api/health`. Опрацьовується один спільний навчальний набір даних.
