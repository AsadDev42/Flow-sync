const supabaseUrl = 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';

async function fetchSchema() {
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/profiles?limit=1`, {
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`
      }
    });
    const data = await res.json();
    console.log('Workspaces:', data);
  } catch (e) {
    console.error(e);
  }
}

fetchSchema();