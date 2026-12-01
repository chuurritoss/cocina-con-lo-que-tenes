# Cocina con lo que tenés
## Instalar y ejecutar
    python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
    pip install -r requirements.txt
    SECRET_KEY="una-clave-larga" python app.py        # http://localhost:5000
La base SQLite (cocina.db) se crea sola en el primer arranque.
## Publicar con HTTPS (Render / Railway / Fly.io)
Subí la carpeta a GitHub, creá un Web Service con:
- Build: `pip install -r requirements.txt`  - Start: `gunicorn app:app`
- Variables: `SECRET_KEY` (larga y aleatoria) y `HTTPS=1`.
La plataforma te da un enlace https://… accesible desde cualquier navegador. Para persistir usuarios, montá un disco y definí `DB_PATH`, o migrá a PostgreSQL.
## Ampliar
Más ingredientes: `ING` en data.py. Más recetas: `R` en data.py. El motor (app.py) valida que ningún ingrediente fuera de la selección aparezca en una receta.
