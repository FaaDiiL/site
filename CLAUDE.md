## Lärdomar från fabriken

- vue-i18n: createI18n återanvänder en befintlig global instance – tester som vill styra messages måste skapa en ny instance (t.ex. via createI18n().global) eller lita på att appens index.ts redan registrerat språken.
- Ny datamapp för servern måste gitignoras i både root- och server/.gitignore eftersom Procfile kör node server/dist/main.js från repots rot.
