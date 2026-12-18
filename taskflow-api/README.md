# TaskFlow API - КП 2.14

## Запуск

З кореня репозиторію встановіть залежності, застосуйте міграції до локальної D1 і запустіть Worker та Vite в окремих терміналах.

```sh
npm ci
npx wrangler d1 migrations apply taskflow-db --config taskflow-api/wrangler.jsonc --local
npx wrangler dev --config taskflow-api/wrangler.jsonc
npm run dev
```

Відкрийте http://localhost:5173. Для перевірки API в окремій локальній базі виконайте `node taskflow-api/scripts/check-auth.mjs`. Скрипт створює два навчальні акаунти з випадковими паролями, перевіряє CRUD, власника та завершення сесії. У термінал потрапляють лише результати перевірок.

## Контракт

| Метод | Маршрут | Успішна відповідь |
| --- | --- | --- |
| GET | /api/health | 200, стан схеми D1 |
| POST | /api/auth/register | 201, token, user, expiresAt |
| POST | /api/auth/login | 200, token, user, expiresAt |
| GET | /api/auth/me | 200, id, email, expiresAt |
| POST | /api/auth/logout | 200, ok |
| GET | /api/tasks, /api/projects | 200, масив власних записів |
| GET | /api/tasks/:id, /api/projects/:id | 200, власний запис |
| POST | /api/tasks, /api/projects | 201, створений запис |
| PUT | /api/tasks/:id, /api/projects/:id | 200, оновлений запис |
| DELETE | /api/tasks/:id, /api/projects/:id | 200, ok |
| GET | /api/statistics | 200, статистика власних завдань |

Захищені запити приймають Authorization: Bearer <token>. Сесія діє 8 годин. Паролі (12-128 символів) перевіряються scrypt із випадковою сіллю, D1 зберігає SHA-256 токена. Реєстрація і вхід обмежені за IP та хешем email. SQL використовує owner_id із перевіреної сесії. Непорожній проєкт повертає 409, чужий запис і чужий projectId - 404.

Попередня оболонка в AppBeforeAuth.vue, локальні Pinia/IndexedDB і Kanban збережені для наступної інтеграції. Поточна оболонка використовує приватні серверні дані. API виключено з кешування Service Worker.

## Розгортання

У наявній хмарній D1, де вже створено projects і tasks, необхідно застосувати лише SQL міграції 0002_auth.sql. Існуючі записи збережуться з owner_id = NULL. Для нового середовища застосуйте обидві міграції. Розгортайте API раніше за frontend. Frontend обслуговує статичні ресурси та передає /api через service binding API до taskflow-api. Обидва Worker налаштовані на GitHub Builds.

```sh
npx wrangler deploy --config taskflow-api/wrangler.jsonc
npm run build
npx wrangler deploy
```

Для хмарної автентифікації потрібен CPU, достатній для scrypt з N=16384, r=8, p=5. На безкоштовному тарифі можливе перевищення CPU-ліміту. Для навчання використовуйте вигадані email та паролі.
