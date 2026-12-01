import os, re, json, sqlite3, unicodedata, difflib
from flask import Flask, request, jsonify, session, send_from_directory, g
from werkzeug.security import generate_password_hash, check_password_hash
from data import ING, R

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.secret_key = os.environ.get("SECRET_KEY", "cambiar-en-produccion")
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                  SESSION_COOKIE_SECURE=os.environ.get("HTTPS", "0") == "1")
DB = os.environ.get("DB_PATH", os.path.join(os.path.dirname(__file__), "cocina.db"))

def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB); g.db.row_factory = sqlite3.Row
    return g.db
@app.teardown_appcontext
def close(_):
    d = g.pop("db", None)
    if d: d.close()

def init_db():
    c = sqlite3.connect(DB)
    c.executescript("""CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pw TEXT NOT NULL, pantry TEXT DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS favorites(user_id INT, recipe_id TEXT, PRIMARY KEY(user_id,recipe_id));
    CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, user_id INT, recipe_id TEXT, ts TEXT DEFAULT CURRENT_TIMESTAMP);""")
    c.commit(); c.close()

def norm(s):
    return "".join(ch for ch in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(ch) != "Mn").strip()

I = {r[0]: dict(key=r[0], name=r[1], cat=r[2], kcal=r[3], p=r[4], c=r[5], f=r[6], fib=r[7], unit=r[8],
                syn=[norm(x) for x in r[9].split(",")]) for r in ING}
MEAT = {"Carnes", "Embutidos", "Pescados y mariscos"}
ANIMAL = MEAT | {"Huevos", "Lácteos y quesos"}
GLUTEN = {"harina", "pan", "fideos", "avena"}
ADDED_SUGAR = {"azucar", "miel"}

def qty_text(k, g_):
    u = I[k]["unit"]
    if isinstance(u, (int, float)):
        n = round(g_ / u * 2) / 2
        return f"{n:g} unidad" + ("" if n == 1 else "es")
    return f"{round(g_)} {u}"

def tags(keys):
    cats = {I[k]["cat"] for k in keys}
    t = []
    if not cats & MEAT: t.append("vegetariana")
    if not cats & ANIMAL and "miel" not in keys: t.append("vegana")
    if not set(keys) & GLUTEN: t.append("sin gluten")
    if "Lácteos y quesos" not in cats and "manteca" not in keys: t.append("sin lactosa")
    if not set(keys) & ADDED_SUGAR: t.append("sin azúcar añadida")
    return t

def build(rec, sel, p):
    rid, name, emoji, desc, meals, prof, ings, equip, base, prep, cook, diff, steps = rec
    excl = set(p.get("exclude", []))
    servings = max(1, min(int(p.get("portions") or base), 20)); f = servings / base
    used = []
    for spec, grams, opt in ings:
        k = next((a for a in spec.split("|") if a in sel and a not in excl), None)
        if k is None:
            if opt: continue
            return None
        used.append((k, grams * f))
    keys = [k for k, _ in used]
    tot = {"kcal": 0, "p": 0, "c": 0, "f": 0, "fib": 0}
    for k, g_ in used:
        for n in tot: tot[n] += I[k][n] * g_ / 100
    per = {n: round(v / servings, 1) for n, v in tot.items()}
    tg = tags(keys)
    return dict(id=rid, name=name, emoji=emoji, desc=desc, meals=meals, profile=prof, prep=prep, cook=cook, total=prep + cook,
                portions=servings, difficulty=diff, equipment=equip or ["ninguno"], tags=tg, kcal=round(per["kcal"]),
                protein=per["p"], carbs=per["c"], fat=per["f"], fiber=per["fib"],
                ingredients=[dict(key=k, name=I[k]["name"], qty=qty_text(k, g_)) for k, g_ in used],
                steps=[dict(text=t, min=m) for t, m in steps],
                unused=[I[k]["name"] for k in sel if k in I and k not in keys],
                used_count=len(keys), nutrition_note="Valores estimados a partir de tablas nutricionales por 100 g.")

def validate(r, sel, meal, sweet):
    """Verificación final: ningún ingrediente fuera de la selección, tipo de comida y perfil respetados."""
    if any(i["key"] not in sel for i in r["ingredients"]): return False
    if meal != "cualquiera" and meal not in r["meals"]: return False
    if sweet in ("dulce", "salado") and r["profile"] != sweet: return False
    return bool(r["ingredients"]) and all(s["text"] for s in r["steps"])

@app.post("/api/recipes")
def recipes():
    p = request.get_json(force=True, silent=True) or {}
    sel = {k for k in p.get("selected", []) if k in I}
    meal = p.get("meal"); sweet = p.get("sweet", "indistinto")
    if not meal: return jsonify(error="Elegí qué comida querés preparar."), 400
    if not sel: return jsonify(error="Seleccioná al menos un ingrediente."), 400
    eq = set(p.get("equipment", [])); seen = set(p.get("seen", [])); out = []
    for rec in R:
        if rec[0] in seen: continue
        r = build(rec, sel, p)
        if not r or not validate(r, sel, meal, sweet): continue
        if eq and not set(r["equipment"]) <= (eq | {"ninguno"}): continue
        if p.get("max_time") and r["total"] > int(p["max_time"]): continue
        if p.get("difficulty") and r["difficulty"] > int(p["difficulty"]): continue
        if p.get("max_kcal") and r["kcal"] > int(p["max_kcal"]): continue
        diet = p.get("diet", [])
        if any(d not in r["tags"] for d in diet): continue
        if p.get("high_protein") and r["protein"] < 20: continue
        if p.get("low_carb") and r["carbs"] > 30: continue
        if p.get("healthy") and (r["kcal"] > 500 or "sin azúcar añadida" not in r["tags"]): continue
        out.append(r)
    sk = {"kcal": ("kcal", 0), "protein": ("protein", 1), "time": ("total", 0), "difficulty": ("difficulty", 0), "used": ("used_count", 1)}
    key, rev = sk.get(p.get("sort", "used"), sk["used"])
    out.sort(key=lambda r: r[key], reverse=bool(rev))
    if p.get("single"): out = out[:1]
    if not out:
        return jsonify(recipes=[], message="No hay una combinación viable con estos ingredientes y filtros. No agregamos ingredientes que no marcaste.")
    if session.get("uid"):
        for r in out: db().execute("INSERT INTO history(user_id,recipe_id) VALUES(?,?)", (session["uid"], r["id"]))
        db().commit()
    return jsonify(recipes=out)

@app.get("/api/ingredients")
def ingredients():
    q = norm(request.args.get("q", ""))
    items = list(I.values())
    if q:
        hit = [i for i in items if q in norm(i["name"]) or any(q in s for s in i["syn"])]
        if not hit:
            words = {norm(i["name"]): i for i in items}
            words.update({s: i for i in items for s in i["syn"]})
            hit = [words[m] for m in difflib.get_close_matches(q, words, n=6, cutoff=.6)]
        items = list({i["key"]: i for i in hit}.values())
    return jsonify([{k: i[k] for k in ("key", "name", "cat", "kcal", "p", "c", "f", "fib")} for i in items])

def need_user():
    return session.get("uid")
@app.post("/api/register")
def register():
    d = request.get_json(force=True, silent=True) or {}
    e, pw = (d.get("email") or "").strip().lower(), d.get("password") or ""
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", e) or len(pw) < 8:
        return jsonify(error="Email inválido o contraseña de menos de 8 caracteres."), 400
    try:
        cur = db().execute("INSERT INTO users(email,pw) VALUES(?,?)", (e, generate_password_hash(pw))); db().commit()
    except sqlite3.IntegrityError:
        return jsonify(error="Ese email ya está registrado."), 409
    session["uid"] = cur.lastrowid; return jsonify(email=e)
@app.post("/api/login")
def login():
    d = request.get_json(force=True, silent=True) or {}
    u = db().execute("SELECT * FROM users WHERE email=?", ((d.get("email") or "").strip().lower(),)).fetchone()
    if not u or not check_password_hash(u["pw"], d.get("password") or ""):
        return jsonify(error="Email o contraseña incorrectos."), 401
    session["uid"] = u["id"]; return jsonify(email=u["email"], pantry=json.loads(u["pantry"]))
@app.post("/api/logout")
def logout():
    session.clear(); return jsonify(ok=True)
@app.route("/api/pantry", methods=["GET", "PUT"])
def pantry():
    if not need_user(): return jsonify(error="Iniciá sesión."), 401
    if request.method == "PUT":
        data = json.dumps((request.get_json(force=True, silent=True) or {}).get("items", [])[:300])
        db().execute("UPDATE users SET pantry=? WHERE id=?", (data, session["uid"])); db().commit(); return jsonify(ok=True)
    return jsonify(items=json.loads(db().execute("SELECT pantry FROM users WHERE id=?", (session["uid"],)).fetchone()[0]))
@app.route("/api/favorites", methods=["GET", "POST", "DELETE"])
def favorites():
    if not need_user(): return jsonify(error="Iniciá sesión para guardar favoritas."), 401
    rid = (request.get_json(silent=True) or {}).get("id")
    if request.method == "POST": db().execute("INSERT OR IGNORE INTO favorites VALUES(?,?)", (session["uid"], rid))
    if request.method == "DELETE": db().execute("DELETE FROM favorites WHERE user_id=? AND recipe_id=?", (session["uid"], rid))
    db().commit()
    return jsonify(ids=[r[0] for r in db().execute("SELECT recipe_id FROM favorites WHERE user_id=?", (session["uid"],))])
@app.get("/api/history")
def history():
    if not need_user(): return jsonify(error="Iniciá sesión."), 401
    rows = db().execute("SELECT recipe_id, ts FROM history WHERE user_id=? ORDER BY id DESC LIMIT 30", (session["uid"],)).fetchall()
    names = {r[0]: r[1] for r in R}
    return jsonify(items=[dict(id=r[0], name=names.get(r[0], r[0]), ts=r[1]) for r in rows])
@app.get("/api/me")
def me():
    u = db().execute("SELECT email FROM users WHERE id=?", (session.get("uid"),)).fetchone() if session.get("uid") else None
    return jsonify(email=u["email"] if u else None)
@app.get("/")
def index():
    return send_from_directory("static", "index.html")

init_db()
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
