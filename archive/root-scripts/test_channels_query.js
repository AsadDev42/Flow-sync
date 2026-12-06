import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://rfprkxtkvlvxxybqibui.supabase.co";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI";

const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
  console.log("Checking channels...");
  const { data, error } = await supabase
    .from('channels')
    .select('*, channel_members(user_id, last_read_at), messages(created_at)')
    .limit(1);

  if (error) {
    console.error("Query Error:", error);
  } else {
    console.log("Query Success:", data);
  }
}

check();
