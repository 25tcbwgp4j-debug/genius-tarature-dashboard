#!/usr/bin/env bash
# Pubblica la dashboard (progetto Vercel «tarature-dashboard»).
# 31/12/2026 (S-51): si pubblica SOLO quello che è nel commit, da una copia pulita fuori dalla cartella di lavoro.
# Prima partiva la cartella così com'era: le modifiche a metà di un'altra sessione finivano online senza commit.
#   bash deploy.sh                 → si ferma se ci sono modifiche non committate
#   bash deploy.sh --solo-commit   → pubblica l'ultimo commit e lascia fuori le modifiche non committate (le elenca)
set -euo pipefail

QUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export VERCEL_PROJECT_ID="prj_YGDvHDTsgf5tsJyzUEA9DITkqnrc"   # tarature-dashboard
export VERCEL_ORG_ID="team_4Huien3Mr5ywrdLti9SvO41c"

SPORCHI="$(git -C "$QUI" status --porcelain)"
if [ -n "$SPORCHI" ]; then
  echo "Modifiche NON committate nella cartella:"; echo "$SPORCHI"
  if [ "${1:-}" != "--solo-commit" ]; then
    echo "ERRORE: fai il commit delle tue modifiche. Se sono di un'altra sessione: bash deploy.sh --solo-commit"
    exit 1
  fi
  echo "→ restano FUORI dalla pubblicazione."
fi
if [ -n "$(git -C "$QUI" log --oneline '@{u}..HEAD' 2>/dev/null)" ]; then
  echo "ATTENZIONE: ci sono commit non ancora su GitHub (git push)."
fi

COPIA="$(mktemp -d)/tarature-dashboard"
pulisci() { git -C "$QUI" worktree remove --force "$COPIA" 2>/dev/null || true; }
trap pulisci EXIT
git -C "$QUI" worktree add --quiet --detach "$COPIA" HEAD
echo "Pubblico $(git -C "$COPIA" log --oneline -1)"
cd "$COPIA"
npx vercel --prod --yes
echo "Deploy Tarature completato."
