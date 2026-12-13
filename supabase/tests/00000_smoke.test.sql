BEGIN;
SELECT plan(1);
SELECT pass('pgTAP is installed and working');
SELECT * FROM finish();
ROLLBACK;
