import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { CheckCircle2, Zap } from "lucide-react";
import { motion } from "framer-motion";

export default function Billing() {
  const [isAnnual, setIsAnnual] = useState(true);

  const plans = [
    {
      name: "Starter",
      price: isAnnual ? "10" : "12",
      desc: "Perfect for small teams getting started.",
      features: [
        "Up to 5 Team Members",
        "3 Projects",
        "10GB Storage",
        "Basic Messaging",
        "Basic Tasks & Kanban",
        "Client Portal"
      ],
      current: false
    },
    {
      name: "Growth",
      price: isAnnual ? "20" : "25",
      desc: "Ideal for growing agencies and software houses.",
      features: [
        "Up to 20 Team Members",
        "Unlimited Projects",
        "100GB Storage",
        "Advanced Messaging",
        "Video Meetings",
        "AI Assistant Access",
        "Priority Support"
      ],
      current: true,
      highlighted: true
    },
    {
      name: "Enterprise",
      price: isAnnual ? "30" : "40",
      desc: "For large organizations with complex needs.",
      features: [
        "Unlimited Team Members",
        "Unlimited Projects",
        "Unlimited Storage",
        "Advanced AI Features",
        "Custom Permissions",
        "Advanced Reporting",
        "Premium 24/7 Support"
      ],
      current: false
    }
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <h1 className="text-4xl font-bold tracking-tight text-foreground mb-4">Plans & Billing</h1>
        <p className="text-muted-foreground text-lg mb-8">Choose the perfect plan for your team's needs. Upgrade or downgrade at any time.</p>
        
        <div className="flex items-center justify-center gap-4">
          <span className={`text-sm ${!isAnnual ? "text-foreground font-semibold" : "text-muted-foreground"}`}>Monthly</span>
          <Switch checked={isAnnual} onCheckedChange={setIsAnnual} />
          <span className={`text-sm ${isAnnual ? "text-foreground font-semibold" : "text-muted-foreground"}`}>
            Annually <span className="text-primary text-xs ml-1">(Save 20%)</span>
          </span>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        {plans.map((plan, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
          >
            <Card className={`relative p-8 h-full flex flex-col ${
              plan.highlighted 
                ? "bg-primary/5 border-primary shadow-[0_0_30px_rgba(59,130,246,0.15)]" 
                : "glass-panel"
            }`}>
              {plan.highlighted && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-white px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1">
                  <Zap className="w-3 h-3" /> Most Popular
                </div>
              )}
              
              <div className="mb-6">
                <h3 className="text-2xl font-bold text-foreground mb-2">{plan.name}</h3>
                <p className="text-sm text-muted-foreground h-10">{plan.desc}</p>
              </div>

              <div className="mb-8">
                <span className="text-4xl font-bold text-foreground">${plan.price}</span>
                <span className="text-muted-foreground">/user/mo</span>
              </div>

              <div className="flex-1">
                <ul className="space-y-4 mb-8">
                  {plan.features.map((feature, j) => (
                    <li key={j} className="flex items-start gap-3 text-sm text-muted-foreground">
                      <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button 
                className={`w-full ${
                  plan.current 
                    ? "bg-background/50 hover:bg-background/50 text-foreground cursor-default border border-border/50" 
                    : plan.highlighted
                      ? "bg-primary hover:bg-primary/90 text-white"
                      : "bg-background/50 hover:bg-black/5 dark:hover:bg-white/5 text-foreground border border-border/50"
                }`}
                variant={plan.current ? "secondary" : "default"}
              >
                {plan.current ? "Current Plan" : "Upgrade"}
              </Button>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="mt-16 pt-8 border-t border-border/50">
        <h3 className="text-xl font-bold text-foreground mb-6">Billing History</h3>
        <Card className="glass-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-background/50 border-b border-border/50">
                <tr>
                  <th className="px-6 py-4 font-medium">Date</th>
                  <th className="px-6 py-4 font-medium">Amount</th>
                  <th className="px-6 py-4 font-medium">Plan</th>
                  <th className="px-6 py-4 font-medium">Status</th>
                  <th className="px-6 py-4 font-medium text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {[
                  { date: "Oct 1, 2023", amount: "$100.00", plan: "Growth (5 users)", status: "Paid" },
                  { date: "Sep 1, 2023", amount: "$100.00", plan: "Growth (5 users)", status: "Paid" },
                  { date: "Aug 1, 2023", amount: "$100.00", plan: "Growth (5 users)", status: "Paid" },
                ].map((row, i) => (
                  <tr key={i} className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 text-foreground">{row.date}</td>
                    <td className="px-6 py-4 text-foreground">{row.amount}</td>
                    <td className="px-6 py-4 text-muted-foreground">{row.plan}</td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-1 rounded-full text-xs font-medium bg-green-500/10 text-green-500 border border-green-500/20">
                        {row.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <Button variant="ghost" size="sm" className="text-primary hover:text-primary/80">Download</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}