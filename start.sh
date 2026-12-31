#!/usr/bin/env bash
# Starts the whole practice shop on this machine without Docker. Press Ctrl+C to stop it.
# Needs Java 21, Maven, Node 22.18 and PostgreSQL. It checks each one first and says what is missing.
# Another database: DB_HOST, DB_PORT, DB_USER and DB_PASSWORD. Fresh jars and pages: ./start.sh --build. Exactly the ones that are there: ./start.sh --as-built
set -euo pipefail
cd "$(dirname "$0")"

export DB_USER="${DB_USER:-shops}" DB_PASSWORD="${DB_PASSWORD:-shops}"
db_host="${DB_HOST:-127.0.0.1}" db_port="${DB_PORT:-5432}"
missing=()
need() { missing+=("$1"); }
has() { command -v "$1" >/dev/null 2>&1; }
# Bash can open a connection by itself, so no other tool is needed to see whether a port answers.
open_port() { (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null; }

if ! has java || ! [ "$(java -version 2>&1 | sed -nE 's/.*version "([0-9]+).*/\1/p')" -ge 21 ] 2>/dev/null; then need "Java 21 or newer: https://adoptium.net"; fi
if ! has node || ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)'; then need "Node 22.18 or newer: https://nodejs.org"; fi

gallery=services/gallery/target/gallery.jar orders=services/orders/target/orders.jar
newer() { [ ! -e "$1" ] || [ -n "$(find "${@:2}" -type f -newer "$1" -print -quit 2>/dev/null)" ]; }
build_jars=false build_web=false
if [ "${1:-}" = --as-built ]; then
  [ -e "$gallery" ] && [ -e "$orders" ] && [ -e web/dist/office/index.html ] || need "the built jars and pages. Leave out --as-built to make them"
else
  if [ "${1:-}" = --build ] || newer "$gallery" pom.xml contract services/*/pom.xml services/*/src || newer "$orders" pom.xml contract services/*/pom.xml services/*/src; then build_jars=true; fi
  if [ "${1:-}" = --build ] || newer web/dist/office/index.html web/src web/sites web/public web/package.json web/vite.config.ts; then build_web=true; fi
fi
if $build_jars && ! has mvn; then need "Maven 3.9, to build the two services: https://maven.apache.org"; fi
if $build_web && ! has npm; then need "npm, to build the pages. It comes with Node."; fi

databases_help="  createuser --pwprompt $DB_USER     and choose the password \"$DB_PASSWORD\"
    createdb --owner=$DB_USER gallery
    createdb --owner=$DB_USER orders"
if ! open_port "$db_host" "$db_port"; then
  need "PostgreSQL 16 answering at $db_host:$db_port. Once it runs, make the two databases:
  $databases_help"
elif has psql; then
  opens() { PGPASSWORD="$DB_PASSWORD" PGCONNECT_TIMEOUT=5 psql -h "$db_host" -p "$db_port" -U "$DB_USER" -d "$1" -qAtc 'select 1' >/dev/null 2>&1; }
  opens gallery && opens orders || need "the databases gallery and orders, open to the user \"$DB_USER\". To make them:
  $databases_help"
fi
busy=""
for port in 8081 8082 8787 8788 8789; do if open_port 127.0.0.1 "$port"; then busy="$busy $port"; fi; done
if [ -n "$busy" ]; then need "these ports, which something is already using:$busy. Is the shop open already?"; fi
if [ ${#missing[@]} -gt 0 ]; then
  echo "Not started yet. This is still needed:" >&2
  printf '  - %s\n' "${missing[@]}" >&2
  exit 1
fi

if $build_jars; then echo "Building the services. The first time takes a few minutes."; mvn -q -B -ntp package -DskipTests; fi
if $build_web; then
  echo "Building the pages."
  [ -d web/node_modules ] || (cd web && npm ci --ignore-scripts --no-audit --no-fund)
  (cd web && npm run --silent build -- --no-types)
fi

logs=target/run
mkdir -p "$logs"
running=()
stop() { trap - EXIT INT TERM; [ ${#running[@]} -eq 0 ] || kill "${running[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
trap stop EXIT
trap 'exit 0' INT TERM

export SPRING_PROFILES_ACTIVE=demo SERVICE_KEY=demo-service-key-not-a-secret
export GALLERY_URL=http://127.0.0.1:8081 ORDERS_URL=http://127.0.0.1:8082
service() { # name, jar, port
  PORT=$3 DB_URL="jdbc:postgresql://$db_host:$db_port/$1" java -jar "$2" >"$logs/$1.log" 2>&1 &
  local pid=$!
  running+=("$pid")
  printf 'Starting %s ' "$1"
  for _ in $(seq 120); do
    if healthy "$3"; then echo "ready"; return; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    printf .; sleep 0.5
  done
  echo; echo "The $1 service did not start. The end of $logs/$1.log says:" >&2; tail -n 15 "$logs/$1.log" >&2; exit 1
}
healthy() { node -e 'fetch(`http://127.0.0.1:${process.argv[1]}/actuator/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))' "$1"; }

service gallery "$gallery" 8081
service orders "$orders" 8082
env -u PORT -u HOST SIDE=all DEMO=true node web/server/main.ts >"$logs/web.log" 2>&1 &
running+=("$!")
for _ in $(seq 50); do if open_port 127.0.0.1 8789 || ! kill -0 "${running[2]}" 2>/dev/null; then break; fi; sleep 0.2; done
if ! open_port 127.0.0.1 8789; then echo "The front door did not start. $logs/web.log says:" >&2; tail -n 15 "$logs/web.log" >&2; exit 1; fi

cat <<TEXT

The practice shop is open. Nothing here costs money.
  Shop    http://127.0.0.1:8787
  Studio  http://127.0.0.1:8788   for artists
  Office  http://127.0.0.1:8789   for the owner
Logs are in $logs. Press Ctrl+C to stop.
TEXT
# If any of the three stops, stop the others too. (The bash on a Mac is too old for "wait -n".)
while kill -0 "${running[0]}" 2>/dev/null && kill -0 "${running[1]}" 2>/dev/null && kill -0 "${running[2]}" 2>/dev/null; do sleep 1; done
echo "One part stopped, so the rest is stopping too. See $logs." >&2
exit 1
