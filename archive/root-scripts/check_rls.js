const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  'https://rfprkxtkvlvxxybqibui.supabase.co',
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJmcHJreHRrdmx2eHh5YnFpYnVpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MzE1OTExMDQsImV4cCI6MjA0NzE2NzEwNH0.xxx' // We'll use anon key if needed, wait, we can just query pg_policies? Anon can't query pg_policies.
);
