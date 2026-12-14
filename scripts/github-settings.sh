#!/usr/bin/env bash
# Applies Kepthive's GitHub repository settings. Safe to re-run.
# Needs the GitHub CLI, signed in as a repo admin: `gh auth login`
#
#   scripts/github-settings.sh [owner/repo]
#
# Secret scanning, code scanning and branch rules are free on public
# repositories; on a private repo some of these steps fail without a paid plan.
set -euo pipefail

repo="${1:-claudiunz/kepthive}"

echo "General: Discussions on, squash merges only (titled by the pull request), delete merged branches"
gh api -X PATCH "repos/$repo" --silent \
  -F has_discussions=true -F has_wiki=false -F has_projects=true \
  -F allow_squash_merge=true -F allow_merge_commit=false \
  -F allow_rebase_merge=false -F delete_branch_on_merge=true \
  -F allow_update_branch=true \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY

echo "Security: Dependabot alerts and fixes, private vulnerability reports"
gh api -X PUT "repos/$repo/vulnerability-alerts" --silent
gh api -X PUT "repos/$repo/automated-security-fixes" --silent
gh api -X PUT "repos/$repo/private-vulnerability-reporting" --silent

echo "Security: secret scanning with push protection"
gh api -X PATCH "repos/$repo" --silent \
  -f "security_and_analysis[secret_scanning][status]=enabled" \
  -f "security_and_analysis[secret_scanning_push_protection][status]=enabled"

echo "Security: CodeQL code scanning (default setup)"
gh api -X PATCH "repos/$repo/code-scanning/default-setup" --silent \
  -f state=configured

echo "Branch rules for main"
# Contributors must open a pull request that passes CI. No force pushes or
# deleting main. Repo admins can bypass, so you can still push small fixes.
ruleset='{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }
  ],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true
    } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [{ "context": "check" }]
    } }
  ]
}'
existing=$(gh api "repos/$repo/rulesets" --jq '.[] | select(.name == "main") | .id')
if [ -n "$existing" ]; then
  gh api -X PUT "repos/$repo/rulesets/$existing" --silent --input - <<<"$ruleset"
else
  gh api -X POST "repos/$repo/rulesets" --silent --input - <<<"$ruleset"
fi

echo "Actions: read-only workflow token, workflows can't approve pull requests"
gh api -X PUT "repos/$repo/actions/permissions/workflow" --silent \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false

echo "Done."
