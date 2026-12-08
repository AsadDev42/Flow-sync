import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  MoreHorizontal, Download, Trash2,
  Link as LinkIcon, Edit2, MoveRight, Eye,
} from "lucide-react";
import { getFileIcon, isPreviewable } from "./fileIcon";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuPortal, DropdownMenuSubContent,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useDisplayUrl } from "@/hooks/useDisplayUrl";

export type FileNode = {
  id: string;
  name: string;
  type: "folder" | "file";
  fileType?: string;
  size: string;
  sizeBytes?: number;
  date: string;
  rawDate: Date;
  owner: string;
  ownerAvatar?: string;
  url?: string;
  storagePath?: string | null;
  parentId: string | null;
};

export interface FileCardProps {
  file: FileNode;
  location?: string;
  allFolders: FileNode[];
  onPreview: () => void;
  onDownload: () => void;
  onRename: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  onMove: (targetId: string | null) => void;
}

export function FileActions({ file, allFolders, onPreview, onDownload, onRename, onCopyLink, onDelete, onMove }: FileCardProps) {
  const canPreview = isPreviewable(file.fileType);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${file.name}`} className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0">
          <MoreHorizontal className="w-3.5 h-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {canPreview && (
          <DropdownMenuItem onClick={onPreview}>
            <Eye className="w-4 h-4 mr-2" /> Preview
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onDownload}>
          <Download className="w-4 h-4 mr-2" /> Download
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onRename}>
          <Edit2 className="w-4 h-4 mr-2" /> Rename
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCopyLink}>
          <LinkIcon className="w-4 h-4 mr-2" /> Copy Link
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <MoveRight className="w-4 h-4 mr-2" /> Move to
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => onMove(null)}>Root Directory</DropdownMenuItem>
              {allFolders.map((f) => (
                <DropdownMenuItem key={f.id} onClick={() => onMove(f.id)}>{f.name}</DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onDelete}>
          <Trash2 className="w-4 h-4 mr-2" /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function FileCard({ file, location, allFolders, onPreview, onDownload, onRename, onCopyLink, onDelete, onMove }: FileCardProps) {
  const { Icon, color, bg } = getFileIcon(file.fileType);
  const canPreview = isPreviewable(file.fileType);
  const isImage = ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(file.fileType || "");
  const displayUrl = useDisplayUrl(file.storagePath ?? file.url);

  return (
    <Card className="group overflow-hidden hover:border-primary/40 transition-all flex flex-col">
      <div
        className={`relative h-28 flex items-center justify-center ${bg} overflow-hidden`}
      >
        {isImage && displayUrl ? (
          <img src={displayUrl} alt={file.name} className="w-full h-full object-cover" />
        ) : (
          <Icon className={`w-10 h-10 ${color}`} />
        )}
        {canPreview && (
          <button
            type="button"
            aria-label={`Preview ${file.name}`}
            onClick={onPreview}
            className="absolute inset-0 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span aria-hidden="true" className="self-end ml-auto m-2 rounded-full bg-black/70 p-1.5 text-white [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity">
              <Eye className="w-4 h-4 text-white" />
            </span>
          </button>
        )}
      </div>
      <div className="p-2.5 flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-foreground truncate" title={file.name}>{file.name}</p>
          {location && <p className="truncate text-xs text-muted-foreground" title={location}>{location}</p>}
          <div className="flex items-center gap-1.5 mt-1">
            {file.ownerAvatar ? (
              <img src={file.ownerAvatar} alt={file.owner} className="w-3.5 h-3.5 rounded-full object-cover shrink-0" title={`Uploaded by ${file.owner}`} />
            ) : (
              <div className="w-3.5 h-3.5 rounded-full bg-primary/10 flex items-center justify-center shrink-0" title={`Uploaded by ${file.owner}`}>
                <span className="text-[8px] font-medium text-primary">{file.owner.charAt(0).toUpperCase()}</span>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground truncate">{file.size}</p>
          </div>
        </div>
        <FileActions
          file={file}
          allFolders={allFolders}
          onPreview={onPreview}
          onDownload={onDownload}
          onRename={onRename}
          onCopyLink={onCopyLink}
          onDelete={onDelete}
          onMove={onMove}
        />
      </div>
    </Card>
  );
}
