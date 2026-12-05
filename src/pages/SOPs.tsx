import { useState, useEffect } from "react";
import { copyToClipboard } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileText, Search, Plus, Folder, MoreHorizontal, File } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export default function SOPs() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All Documents");
  const { userRole, activeWorkspace } = useWorkspace();
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [docToDelete, setDocToDelete] = useState<any>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newContent, setNewContent] = useState("");

  const isAdmin = ["Super Admin", "Owner", "Manager"].includes(userRole);

  const [documents, setDocuments] = useState<any[]>([]);

  const categories = [
    { name: "Company SOPs", count: documents.filter(d => d.category === "Company SOPs").length },
    { name: "Privacy Policies", count: documents.filter(d => d.category === "Privacy Policies").length },
    { name: "Terms & Conditions", count: documents.filter(d => d.category === "Terms & Conditions").length },
    { name: "Job Descriptions", count: documents.filter(d => d.category === "Job Descriptions").length },
    { name: "Onboarding Documents", count: documents.filter(d => d.category === "Onboarding Documents").length },
  ];

  useEffect(() => {
    if (activeWorkspace?.id) {
      const fetchDocs = async () => {
        const { db: backendDb } = await import('@/lib/backend');
        const { data, error } = await backendDb.from('sop_documents').select('*').eq('workspace_id', activeWorkspace.id);
        if (data) setDocuments(data);
      };
      fetchDocs();
    }
  }, [activeWorkspace?.id]);

  const handleCreate = async () => {
    if (!newTitle || !newCategory) {
      toast({ title: "Error", description: "Please fill in all fields.", variant: "destructive" });
      return;
    }
    try {
      const { db: backendDb } = await import('@/lib/backend');
      const { data: { user } } = await backendDb.auth.getUser();
      if (editingId) {
        const { data, error } = await backendDb.from('sop_documents').update({
          title: newTitle,
          category: newCategory,
          content: newContent,
        }).eq('id', editingId).select().single();
        if (error) throw error;
        setDocuments(documents.map(d => d.id === editingId ? data : d));
        toast({ title: "Document Updated", description: "The SOP has been successfully updated." });
      } else {
        const { data, error } = await backendDb.from('sop_documents').insert({
          workspace_id: activeWorkspace?.id,
          title: newTitle,
          category: newCategory,
          content: newContent,
          created_by: user?.id
        }).select().single();
        if (error) throw error;
        setDocuments([...documents, data as any]);
        toast({ title: "Document Created", description: "The SOP has been successfully created." });
      }
      
      setCreateOpen(false);
      setEditingId(null);
      setNewTitle("");
      setNewCategory("");
      setNewContent("");
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to save document", variant: "destructive" });
    }
  };

  const handleDeleteDoc = async () => {
    if (!docToDelete) return;
    try {
      const { db: backendDb } = await import('@/lib/backend');
      const { error } = await backendDb.from('sop_documents').delete().eq('id', docToDelete.id);
      if (error) throw error;
      setDocuments(documents.filter(d => d.id !== docToDelete.id));
      setDocToDelete(null);
      toast({ title: "Deleted", description: "Document deleted successfully." });
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to delete document", variant: "destructive" });
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">SOPs & Knowledge</h1>
          <p className="text-muted-foreground text-lg">Company policies, guidelines, and standard operating procedures.</p>
        </div>
        {isAdmin && (
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-white gap-2" onClick={() => { setEditingId(null); setNewTitle(""); setNewCategory(""); setNewContent(""); }}>
                <Plus className="w-4 h-4" /> Create Document
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingId ? "Edit SOP" : "Create New SOP"}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Document Title</Label>
                  <Input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="e.g. Employee Handbook" />
                </div>
                <div className="space-y-2">
                  <Label>Category</Label>
                  <Select value={newCategory} onValueChange={setNewCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map(c => (
                        <SelectItem key={c.name} value={c.name}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Content Outline</Label>
                  <Textarea value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="Start typing your document..." className="min-h-[100px]" />
                </div>
                  <Button className="w-full" onClick={handleCreate}>{editingId ? "Save Changes" : "Create Document"}</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input 
            placeholder="Search knowledge base..." 
            className="pl-9 bg-background/50 border-border/50"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="space-y-4">
          <h3 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">Categories</h3>
          <div className="space-y-1">
            <Button 
              variant="ghost" 
              className={`w-full justify-between font-medium ${activeCategory === "All Documents" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
              onClick={() => setActiveCategory("All Documents")}
            >
              <span className="flex items-center gap-2"><Folder className="w-4 h-4" /> All Documents</span>
            </Button>
            {categories.map((cat, i) => (
              <Button 
                key={i} 
                variant="ghost" 
                className={`w-full justify-between font-normal ${activeCategory === cat.name ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                onClick={() => setActiveCategory(cat.name)}
              >
                <span className="flex items-center gap-2"><Folder className="w-4 h-4" /> {cat.name}</span>
                <span className="text-xs">{documents.filter(d => d.category === cat.name).length}</span>
              </Button>
            ))}
          </div>
        </div>

        <div className="md:col-span-3 space-y-4">
          {documents
            .filter(doc => activeCategory === "All Documents" || doc.category === activeCategory)
            .filter(doc => doc.title.toLowerCase().includes(search.toLowerCase()))
            .map((doc) => (
            <Card key={doc.id} className="p-4 glass-panel hover:border-primary/30 transition-all cursor-pointer group flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-semibold text-foreground group-hover:text-primary transition-colors">{doc.title}</h4>
                  <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><Folder className="w-3 h-3" /> {doc.category}</span>
                    <span>•</span>
                    <span>Updated {new Date(doc.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity">
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => {
                    setEditingId(doc.id);
                    setNewTitle(doc.title);
                    setNewCategory(doc.category);
                    setNewContent(doc.content || "");
                    setCreateOpen(true);
                  }}>View / Edit Document</DropdownMenuItem>
                  {isAdmin && (
                    <>
                      <DropdownMenuItem onClick={() => {
                        copyToClipboard(window.location.href);
                        toast({ title: "Link Copied", description: "Document link copied to clipboard." });
                      }}>Share</DropdownMenuItem>
                      <DropdownMenuItem className="text-red-500" onClick={() => setDocToDelete(doc)}>
                        Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </Card>
          ))}
          {documents.filter(doc => activeCategory === "All Documents" || doc.category === activeCategory).filter(doc => doc.title.toLowerCase().includes(search.toLowerCase())).length === 0 && (
            <div className="text-center py-12 text-muted-foreground border border-dashed border-border/50 rounded-xl">
              No documents found matching your search.
            </div>
          )}
        </div>
      </div>
      
      <AlertDialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Document</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{docToDelete?.title}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteDoc} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}