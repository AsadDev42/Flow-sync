import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

export default function Auth() {
  const { activeWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [isLogin, setIsLogin] = useState(true);
  const [isResetPassword, setIsResetPassword] = useState(false);

  const handleGoogleLogin = async () => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/dashboard` }
    });
    if (error) {
      console.error('Google login error:', error.message);
      toast.error(`Google login failed: ${error.message}`);
      setLoading(false);
    }
  };

  const handleMicrosoftLogin = async () => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'azure',
      options: { redirectTo: `${window.location.origin}/dashboard` }
    });
    if (error) {
      console.error('Microsoft login error:', error.message);
      toast.error(`Microsoft login failed: ${error.message}`);
      setLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isResetPassword) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/settings`,
        });
        if (error) throw error;
        toast("Password reset email sent. Please check your inbox.");
        setIsResetPassword(false);
      } else if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast("Logged in successfully");
        
        // Check if user has any workspaces (via org_members primary, workspace_members fallback)
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          let hasWorkspace = false;
          try {
            const { data: orgMember } = await supabase.from('organization_members').select('organization_id').eq('profile_id', user.id).limit(1);
            if (orgMember && orgMember.length > 0) {
              const { data: ws } = await supabase.from('workspaces').select('id').limit(1);
              hasWorkspace = !!(ws && ws.length > 0);
            }
          } catch (_) {
            try {
              const { data } = await supabase.from('workspace_members').select('workspace_id').eq('user_id', user.id).limit(1);
              hasWorkspace = !!(data && data.length > 0);
            } catch (__) { hasWorkspace = false; }
          }
          navigate(hasWorkspace ? "/dashboard" : "/onboarding");
        } else {
          navigate("/dashboard");
        }
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        toast("Account created successfully. Please verify your email.");
        if (data.session) {
          navigate("/onboarding");
        } else {
          setIsLogin(true);
        }
      }
    } catch (error: any) {
      toast.error(error.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-tr from-primary/10 via-background to-secondary/10 -z-10" />
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md space-y-8 glass p-8 rounded-2xl border border-border/50"
      >
        <div className="text-center">
          {activeWorkspace?.logoUrl ? (
            <img src={activeWorkspace.logoUrl} alt="Workspace Logo" className="mx-auto w-16 h-16 rounded-xl object-cover shadow-lg shadow-primary/20 mb-6 bg-white" />
          ) : (
            <div className="mx-auto w-12 h-12 rounded-xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center text-white font-bold text-2xl mb-6 shadow-lg shadow-primary/20">
              {activeWorkspace?.initials || "OF"}
            </div>
          )}
          <h2 className="text-3xl font-bold tracking-tight text-foreground mb-2">Welcome to OneHive</h2>
          <p className="text-muted-foreground">The complete operating system for modern businesses.</p>
        </div>

        <form onSubmit={handleAuth} className="space-y-5 pt-4">
          <div className="space-y-2 text-left">
            <Label>Email</Label>
            <Input 
              type="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required 
            />
          </div>
          {!isResetPassword && (
            <div className="space-y-2 text-left">
              <div className="flex items-center justify-between">
                <Label>Password</Label>
                {isLogin && (
                  <button 
                    type="button" 
                    onClick={() => setIsResetPassword(true)}
                    className="text-xs font-medium text-primary hover:text-primary/80"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <Input 
                type="password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!isResetPassword} 
              />
            </div>
          )}

          <Button disabled={loading} type="submit" className="w-full h-12 text-base font-semibold">
            {loading ? "Loading..." : isResetPassword ? "Reset Password" : isLogin ? "Login" : "Sign Up"}
          </Button>

          <Button 
            type="button"
            variant="ghost" 
            className="w-full text-muted-foreground hover:text-foreground"
            onClick={() => {
              if (isResetPassword) setIsResetPassword(false);
              else setIsLogin(!isLogin);
            }}
          >
            {isResetPassword 
              ? "Back to Login" 
              : isLogin 
                ? "Don't have an account? Sign Up" 
                : "Already have an account? Login"}
          </Button>
          
          <div className="relative py-4">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground font-medium rounded-full">Or continue with</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Button type="button" variant="outline" className="h-12 font-medium hover:bg-secondary/50" onClick={handleGoogleLogin} disabled={loading}>
              <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              Google
            </Button>
            <Button type="button" variant="outline" className="h-12 font-medium hover:bg-secondary/50" onClick={handleMicrosoftLogin} disabled={loading}>
              <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M11.4 24H0V12.6h11.4V24z" fill="#F1511B"/>
                <path d="M24 24H12.6V12.6H24V24z" fill="#80CC28"/>
                <path d="M11.4 11.4H0V0h11.4v11.4z" fill="#00ADEF"/>
                <path d="M24 11.4H12.6V0H24v11.4z" fill="#FBBC09"/>
              </svg>
              Microsoft
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
