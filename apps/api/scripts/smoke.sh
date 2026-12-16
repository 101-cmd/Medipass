#!/bin/bash
# End-to-end API smoke test against a freshly seeded sandbox database.
set -e
BASE=http://localhost:4000/api/v1
JAR=/tmp/medipass-jar.txt
rm -f $JAR

login() { # email
  rm -f $JAR
  curl -s -c $JAR -X POST $BASE/auth/login -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"Dev!Pass123\"}" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["user"]["role"], d["csrfToken"][:8] if "csrfToken" in d else "")'
}

CSRF() { grep medipass_csrf $JAR | awk '{print $7}'; }

echo "== 1. health =="
curl -s $BASE/health | python3 -m json.tool | head -3

echo "== 2. requester login =="
login requester@medipass.dev

echo "== 3. create request =="
REQ=$(curl -s -b $JAR -X POST $BASE/requests -H 'Content-Type: application/json' -H "x-csrf-token: $(CSRF)" \
  -d '{"purpose":"End-to-end smoke test visit request"}')
echo "$REQ" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("created:", d["referenceNumber"], d["status"]); open("/tmp/reqid","w").write(d["id"])'

echo "== 4. approver login and approve =="
login approver@medipass.dev
APPROVE=$(curl -s -b $JAR -X POST $BASE/approvals/$(cat /tmp/reqid)/approve -H 'Content-Type: application/json' -H "x-csrf-token: $(CSRF)" -d '{"note":"Approved via smoke test"}')
echo "$APPROVE" | python3 -m json.tool | head -5

echo "== 5. requester opens slip =="
login requester@medipass.dev
SLIP=$(curl -s -b $JAR $BASE/requests/$(cat /tmp/reqid)/authorization)
echo "$SLIP" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("status:", d["status"], "| qr:", (d["qrPayload"] or "NONE")[:60], "| code:", d["shortCode"]); open("/tmp/qrp","w").write(d["qrPayload"] or "")'
QR=$(cat /tmp/qrp)

echo "== 6. clinic verifies QR =="
login clinic@medipass.dev
curl -s -b $JAR -X POST $BASE/verification/verify -H 'Content-Type: application/json' -H "x-csrf-token: $(CSRF)" \
  -d "{\"code\":\"$QR\"}" | python3 -m json.tool | head -8

echo "== 7. clinic checks in =="
curl -s -b $JAR -X POST $BASE/clinic/check-in -H 'Content-Type: application/json' -H "x-csrf-token: $(CSRF)" \
  -d "{\"code\":\"$QR\"}" | python3 -m json.tool | head -6

echo "== 8. SECOND check-in must fail =="
curl -s -b $JAR -X POST $BASE/clinic/check-in -H 'Content-Type: application/json' -H "x-csrf-token: $(CSRF)" \
  -d "{\"code\":\"$QR\"}" | python3 -m json.tool | head -4

echo "== 9. active visits =="
VISITS=$(curl -s -b $JAR "$BASE/clinic/visits?filter=ACTIVE")
echo "$VISITS" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("active visits:", d["total"]); open("/tmp/authid","w").write(d["items"][0]["authorizationId"])'

echo "== 10. complete visit =="
curl -s -b $JAR -X POST $BASE/clinic/visits/$(cat /tmp/authid)/complete -H 'Content-Type: application/json' -H "x-csrf-token: $(CSRF)" | python3 -m json.tool

echo "== 11. requester sees COMPLETED status =="
login requester@medipass.dev
curl -s -b $JAR $BASE/requests/$(cat /tmp/reqid) | python3 -c 'import json,sys; d=json.load(sys.stdin); print("final status:", d["status"], "| auth:", d["authorization"]["status"])'

echo "== 12. admin overview =="
login admin@medipass.dev
curl -s -b $JAR $BASE/admin/reports | python3 -c 'import json,sys; print(json.load(sys.stdin)["totals"])'
curl -s -b $JAR "$BASE/admin/audit-logs?limit=5" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("audit entries:", d["total"], "| latest:", d["items"][0]["action"])'

echo "== 13. PDF slip =="
login requester@medipass.dev
curl -s -b $JAR $BASE/requests/$(cat /tmp/reqid)/authorization/pdf -o /tmp/slip.pdf -w "HTTP %{http_code}, %{size_download} bytes\n"
file /tmp/slip.pdf 2>/dev/null || python3 -c 'print(open("/tmp/slip.pdf","rb").read(8))'

echo "== 14. authorization without auth => 401 =="
curl -s -o /dev/null -w "%{http_code}\n" $BASE/requests/my

echo "SMOKE TEST DONE"
