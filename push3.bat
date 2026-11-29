@echo off
cd /d "C:\Users\Abde\Desktop\ABDE RAHIM\concours-main"
git add -A
git add -f .vercelignore
for /f %%h in ('git write-tree') do set TREE=%%h
for /f %%c in ('git commit-tree %TREE% -p origin/main -m "chore: remove unused deploy workflow"') do set NEWC=%%c
echo NEWC=%NEWC%
git push origin %NEWC%:refs/heads/main
