import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { ArrowRight, Calendar, Sparkles, Users, Building, MessageSquare, Video, Layout, FileText, Bot, Activity, PlusCircle, UserPlus, Briefcase, Zap, Rocket, Target, CheckCircle2, Star, Quote } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Switch } from "@/components/ui/switch";

const Index = () => {
  const [isAnnual, setIsAnnual] = useState(true);

  return (
    <div className="min-h-screen bg-background text-foreground overflow-hidden">
      {/* Navbar */}
      <nav className="fixed top-0 w-full z-50 glass-panel border-b border-white/10">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-gradient-to-br from-primary to-accent flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold">OneFlow</span>
          </div>
          <div className="hidden md:flex items-center gap-6">
            <a href="#features" className="text-sm font-medium text-muted-foreground hover:text-white transition-colors">Features</a>
            <a href="#how-it-works" className="text-sm font-medium text-muted-foreground hover:text-white transition-colors">How it Works</a>
            <a href="#pricing" className="text-sm font-medium text-muted-foreground hover:text-white transition-colors">Pricing</a>
          </div>
          <div className="flex items-center gap-4">
            <Button variant="ghost" className="hidden md:inline-flex text-white hover:text-white hover:bg-white/10">Log in</Button>
            <Button className="bg-primary hover:bg-primary/90 text-white">Start Free Trial</Button>
          </div>
        </div>
      </nav>

      <main className="pt-32 pb-16">
        {/* Hero Section */}
        <section className="container mx-auto px-4 text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="max-w-4xl mx-auto"
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full glass border border-white/10 mb-8">
              <span className="flex h-2 w-2 rounded-full bg-primary animate-pulse"></span>
              <span className="text-sm font-medium text-muted-foreground">OneFlow is now live</span>
            </div>
            
            <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-6 leading-tight">
              One Workspace. <br className="hidden sm:block" /> Every Workflow.
            </h1>
            
            <p className="text-xl text-muted-foreground mb-10 max-w-2xl mx-auto leading-relaxed">
              The Operating System For Modern Teams. Replace disconnected tools with one unified workspace.
            </p>
            
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button size="lg" className="w-full sm:w-auto h-14 px-8 bg-primary hover:bg-primary/90 text-white text-lg rounded-full">
                Start Free Trial <ArrowRight className="ml-2 w-5 h-5" />
              </Button>
              <Button size="lg" variant="outline" className="w-full sm:w-auto h-14 px-8 border-white/20 hover:bg-white/10 text-white text-lg rounded-full glass">
                <Calendar className="mr-2 w-5 h-5" /> Book Demo
              </Button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="mt-20 relative max-w-6xl mx-auto"
          >
            <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent z-10"></div>
            <div className="absolute -inset-1 bg-gradient-to-r from-primary via-secondary to-accent blur-3xl opacity-20 -z-10 rounded-3xl"></div>
            <img 
              src="https://vibe.filesafe.space/1782121606464761691/assets/66bea8d3-9963-43a2-924b-1491a1570673.png" 
              alt="OneFlow Dashboard" 
              className="rounded-2xl border border-white/10 shadow-2xl relative z-0"
            />
          </motion.div>
        </section>

        {/* Trust Section */}
        <section className="container mx-auto px-4 mt-20">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 py-12 border-y border-white/10">
            <div className="text-center">
              <h3 className="text-4xl font-bold text-white mb-2">500+</h3>
              <p className="text-muted-foreground">Teams</p>
            </div>
            <div className="text-center">
              <h3 className="text-4xl font-bold text-white mb-2">10k+</h3>
              <p className="text-muted-foreground">Projects Managed</p>
            </div>
            <div className="text-center">
              <h3 className="text-4xl font-bold text-white mb-2">99.9%</h3>
              <p className="text-muted-foreground">Uptime</p>
            </div>
            <div className="text-center">
              <h3 className="text-4xl font-bold text-white mb-2">Global</h3>
              <p className="text-muted-foreground">Trusted Worldwide</p>
            </div>
          </div>
        </section>
        {/* Features Section */}
        <section id="features" className="container mx-auto px-4 py-24">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Everything you need to <span className="text-gradient">scale</span></h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Replace your fragmented tool stack with one unified platform designed for modern teams.
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { icon: Users, title: "Team Collaboration", desc: "Work together seamlessly across departments." },
              { icon: Building, title: "Client Portal", desc: "Give clients a dedicated space to track progress." },
              { icon: MessageSquare, title: "Real Time Messaging", desc: "Built-in chat to keep conversations organized." },
              { icon: Video, title: "Video Meetings", desc: "Launch calls directly from your workspace." },
              { icon: Layout, title: "Kanban Boards", desc: "Visualize workflows and move tasks faster." },
              { icon: FileText, title: "File Sharing", desc: "Centralized document management and approvals." },
              { icon: Bot, title: "AI Workspace Assistant", desc: "Automate updates and summarize long threads." },
              { icon: Activity, title: "Project Tracking", desc: "Real-time analytics and timeline views." },
            ].map((feature, i) => (
              <motion.div 
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="glass-panel p-6 rounded-2xl hover:bg-white/5 transition-colors border border-white/5"
              >
                <div className="w-12 h-12 rounded-lg bg-primary/20 flex items-center justify-center mb-4 text-primary">
                  <feature.icon className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-semibold mb-2 text-white">{feature.title}</h3>
                <p className="text-muted-foreground">{feature.desc}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="container mx-auto px-4 py-24 border-t border-white/10">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">From chaos to <span className="text-gradient">clarity</span></h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Get your team up and running in minutes, not weeks.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              { icon: PlusCircle, step: "Step 1", title: "Create Workspace", desc: "Set up your company hub in seconds." },
              { icon: UserPlus, step: "Step 2", title: "Invite Team Members", desc: "Bring your team on board with role-based access." },
              { icon: Building, step: "Step 3", title: "Add Clients", desc: "Create secure portals for external partners." },
              { icon: Briefcase, step: "Step 4", title: "Manage Projects", desc: "Organize work into channels and boards." },
              { icon: Zap, step: "Step 5", title: "Collaborate In Real Time", desc: "Chat, call, and edit documents together." },
              { icon: Rocket, step: "Step 6", title: "Deliver Faster", desc: "Ship projects on time, every time." },
            ].map((step, i) => (
              <motion.div 
                key={i}
                initial={{ opacity: 0, scale: 0.95 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="relative p-6 rounded-2xl border border-white/10 bg-card/20"
              >
                <div className="text-sm font-bold text-primary mb-2">{step.step}</div>
                <h3 className="text-2xl font-bold mb-3 text-white">{step.title}</h3>
                <p className="text-muted-foreground">{step.desc}</p>
                <step.icon className="absolute top-6 right-6 w-8 h-8 text-white/10" />
              </motion.div>
            ))}
          </div>
        </section>
        {/* Showcase Section */}
        <section className="container mx-auto px-4 py-24 border-t border-white/10 overflow-hidden">
          <div className="flex flex-col lg:flex-row items-center gap-12">
            <motion.div 
              initial={{ opacity: 0, x: -40 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="lg:w-1/2"
            >
              <h2 className="text-3xl md:text-5xl font-bold mb-6">See the <span className="text-gradient">big picture</span></h2>
              <p className="text-xl text-muted-foreground mb-8">
                Every tool your team needs, beautifully integrated into a single interface. Stop context switching and start executing.
              </p>
              <ul className="space-y-4">
                {[
                  "Team Chat & Channels",
                  "Kanban & List Views",
                  "Dedicated Client Portals",
                  "AI Powered Assistant",
                  "Real-time Analytics Dashboard"
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3 text-lg text-white">
                    <CheckCircle2 className="text-primary w-6 h-6" /> {item}
                  </li>
                ))}
              </ul>
            </motion.div>
            <motion.div 
              initial={{ opacity: 0, x: 40 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="lg:w-1/2 relative"
            >
              <div className="absolute -inset-4 bg-gradient-to-tr from-primary to-accent blur-3xl opacity-20 -z-10 rounded-full"></div>
              <img 
                src="https://vibe.filesafe.space/1782121606464761691/assets/9a806ae6-ebec-4cfb-881a-3c5c0e6571c7.png" 
                alt="OneFlow Feature Suite" 
                className="rounded-2xl border border-white/10 shadow-2xl"
              />
            </motion.div>
          </div>
        </section>

        {/* Benefits Section */}
        <section className="container mx-auto px-4 py-24 border-t border-white/10">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Stop Using <span className="text-destructive">10 Different Tools</span></h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Consolidate your stack. Save money, reduce confusion, and align your team.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {[
              "Everything In One Platform",
              "Faster Team Communication",
              "Better Client Experience",
              "Centralized Workflows",
              "Reduced Operational Chaos",
              "Increased Productivity"
            ].map((benefit, i) => (
              <motion.div 
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.1 }}
                className="flex items-center gap-4 p-6 rounded-xl bg-card border border-white/5"
              >
                <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-primary" />
                </div>
                <span className="text-lg font-medium text-white">{benefit}</span>
              </motion.div>
            ))}
          </div>
        </section>
        {/* Pricing Section */}
        <section id="pricing" className="container mx-auto px-4 py-24 border-t border-white/10">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Simple, transparent <span className="text-gradient">pricing</span></h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto mb-8">
              Choose the perfect plan for your team's needs.
            </p>
            <div className="flex items-center justify-center gap-4">
              <span className={`text-sm ${!isAnnual ? "text-white font-semibold" : "text-muted-foreground"}`}>Monthly</span>
              <Switch checked={isAnnual} onCheckedChange={setIsAnnual} />
              <span className={`text-sm ${isAnnual ? "text-white font-semibold" : "text-muted-foreground"}`}>
                Annually <span className="text-primary text-xs ml-1">(Save 20%)</span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {[
              {
                name: "Starter",
                desc: "Perfect for small teams getting started.",
                price: isAnnual ? "19" : "24",
                features: ["Up to 5 team members", "Unlimited tasks & projects", "Basic chat & messaging", "5GB storage", "Community support"],
                highlighted: false
              },
              {
                name: "Growth",
                desc: "Ideal for growing agencies and software houses.",
                price: isAnnual ? "49" : "59",
                features: ["Up to 20 team members", "Client portals", "Video meetings", "Advanced analytics", "50GB storage", "Priority support"],
                highlighted: true
              },
              {
                name: "Enterprise",
                desc: "For large organizations with complex needs.",
                price: isAnnual ? "99" : "119",
                features: ["Unlimited team members", "Custom domains", "AI Workspace Assistant", "Role-based access control", "Unlimited storage", "24/7 dedicated support"],
                highlighted: false
              }
            ].map((plan, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: i * 0.1 }}
                className={`relative p-8 rounded-2xl border ${plan.highlighted ? "border-primary bg-primary/5 shadow-[0_0_30px_rgba(59,130,246,0.15)]" : "border-white/10 bg-card/20"}`}
              >
                {plan.highlighted && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-primary text-white px-3 py-1 rounded-full text-xs font-bold">
                    Most Popular
                  </div>
                )}
                <h3 className="text-2xl font-bold text-white mb-2">{plan.name}</h3>
                <p className="text-muted-foreground text-sm mb-6 h-10">{plan.desc}</p>
                <div className="mb-6">
                  <span className="text-4xl font-bold text-white">${plan.price}</span>
                  <span className="text-muted-foreground">/user/mo</span>
                </div>
                <Button className={`w-full mb-8 ${plan.highlighted ? "bg-primary hover:bg-primary/90 text-white" : "bg-white/10 hover:bg-white/20 text-white"}`}>
                  Get Started
                </Button>
                <ul className="space-y-4">
                  {plan.features.map((feat, j) => (
                    <li key={j} className="flex items-center gap-3 text-sm text-muted-foreground">
                      <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> {feat}
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Testimonials Section */}
        <section className="container mx-auto px-4 py-24 border-t border-white/10">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Loved by <span className="text-gradient">builders</span></h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
              Don't just take our word for it. Here's what our customers have to say.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
            {[
              {
                quote: "OneFlow completely eliminated our need for Slack and Trello. Having client portals directly connected to our internal tasks is a game changer.",
                author: "Sarah Jenkins",
                role: "Founder, Creative Agency X",
                avatar: "https://i.pravatar.cc/150?u=sarah"
              },
              {
                quote: "The AI assistant alone saves me 10 hours a week summarizing threads and updating task statuses. Best SaaS investment this year.",
                author: "Michael Chen",
                role: "Product Manager, TechFlow",
                avatar: "https://i.pravatar.cc/150?u=michael"
              },
              {
                quote: "We moved our entire 50-person software house to OneFlow. The transition was seamless and our operational chaos is gone.",
                author: "Elena Rodriguez",
                role: "CEO, DevStudio",
                avatar: "https://i.pravatar.cc/150?u=elena"
              }
            ].map((testimonial, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, scale: 0.95 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="p-8 rounded-2xl bg-card border border-white/5 relative"
              >
                <Quote className="absolute top-6 right-6 w-10 h-10 text-white/5" />
                <div className="flex gap-1 text-primary mb-6">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} className="w-4 h-4 fill-current" />
                  ))}
                </div>
                <p className="text-white text-lg mb-8 relative z-10 leading-relaxed">
                  "{testimonial.quote}"
                </p>
                <div className="flex items-center gap-4">
                  <img src={testimonial.avatar} alt={testimonial.author} className="w-12 h-12 rounded-full" />
                  <div>
                    <div className="font-bold text-white">{testimonial.author}</div>
                    <div className="text-sm text-muted-foreground">{testimonial.role}</div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* FAQ Section */}
        <section className="container mx-auto px-4 py-24 border-t border-white/10 max-w-3xl">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-5xl font-bold mb-4">Frequently Asked <span className="text-gradient">Questions</span></h2>
          </div>
          <Accordion type="single" collapsible className="w-full">
            {[
              { q: "How easy is it to migrate from other tools?", a: "We offer one-click imports from Slack, Trello, Asana, and Jira. Your data is mapped automatically." },
              { q: "Can I invite external clients for free?", a: "Yes! Client portal guests are free and do not count towards your paid seat limit." },
              { q: "Is my data secure?", a: "Absolutely. We use enterprise-grade encryption at rest and in transit, and are SOC2 Type II compliant." },
              { q: "Do you offer a free trial?", a: "We offer a 14-day free trial on all plans with no credit card required." },
              { q: "How does the AI Assistant work?", a: "The AI reads your workspace context to summarize long threads, draft updates, and auto-assign tasks based on project history." },
              { q: "Can I cancel my subscription at any time?", a: "Yes, there are no long-term contracts. You can cancel or downgrade your plan at any time." },
              { q: "Do you have mobile apps?", a: "Yes, OneFlow is fully responsive and we have native iOS and Android apps available." },
              { q: "What kind of support do you provide?", a: "All plans include email support. Growth and Enterprise plans include priority support and a dedicated success manager." }
            ].map((faq, i) => (
              <AccordionItem key={i} value={`item-${i}`} className="border-white/10">
                <AccordionTrigger className="text-left text-lg hover:text-primary transition-colors">{faq.q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground text-base leading-relaxed">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        {/* Final CTA */}
        <section className="container mx-auto px-4 py-24">
          <motion.div 
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="max-w-5xl mx-auto rounded-3xl p-12 md:p-20 text-center relative overflow-hidden glass-panel border-primary/20"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-primary/20 to-accent/20 z-0"></div>
            <div className="relative z-10">
              <h2 className="text-4xl md:text-6xl font-bold text-white mb-6">Build Better Systems. <span className="text-gradient">Move Faster.</span></h2>
              <p className="text-xl text-muted-foreground mb-10 max-w-2xl mx-auto">
                One workspace for your team, clients, projects, files, meetings, and communication.
              </p>
              <Button size="lg" className="h-14 px-10 bg-primary hover:bg-primary/90 text-white text-lg rounded-full shadow-[0_0_40px_rgba(59,130,246,0.4)]">
                Start Free Trial <ArrowRight className="ml-2 w-5 h-5" />
              </Button>
            </div>
          </motion.div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 py-12 bg-background">
        <div className="container mx-auto px-4 text-center text-muted-foreground">
          <div className="flex items-center justify-center gap-2 mb-6">
            <div className="w-6 h-6 rounded bg-gradient-to-br from-primary to-accent flex items-center justify-center">
              <Sparkles className="w-3 h-3 text-white" />
            </div>
            <span className="text-lg font-bold text-white">OneFlow</span>
          </div>
          <p>© 2026 OneFlow Inc. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
