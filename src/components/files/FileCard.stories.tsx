import type { Meta, StoryObj } from "@storybook/react";
import FileCard, { type FileNode } from "./FileCard";

const noop = () => {};

const baseFile: FileNode = {
  id: "file-1",
  name: "brand-hero.png",
  type: "file",
  fileType: "png",
  size: "2.4 MB",
  sizeBytes: 2516582,
  date: "12/5/2026",
  rawDate: new Date("2026-12-05T10:00:00Z"),
  owner: "Ayesha Khan",
  url: undefined,
  storagePath: null,
  parentId: null,
};

const folders: FileNode[] = [
  {
    id: "folder-1",
    name: "Design Assets",
    type: "folder",
    size: "-",
    date: "12/1/2026",
    rawDate: new Date("2026-12-01T10:00:00Z"),
    owner: "Ayesha Khan",
    parentId: null,
  },
];

const meta: Meta<typeof FileCard> = {
  title: "Files/FileCard",
  component: FileCard,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 220 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    allFolders: folders,
    onPreview: noop,
    onDownload: noop,
    onRename: noop,
    onCopyLink: noop,
    onDelete: noop,
    onMove: noop,
  },
};

export default meta;
type Story = StoryObj<typeof FileCard>;

export const ImageFile: Story = { args: { file: baseFile } };

export const PdfFile: Story = {
  args: {
    file: { ...baseFile, id: "file-2", name: "Q4-report.pdf", fileType: "pdf", size: "860 KB", sizeBytes: 880640 },
  },
};

export const VideoFile: Story = {
  args: {
    file: { ...baseFile, id: "file-3", name: "product-demo.webm", fileType: "webm", size: "18.2 MB", sizeBytes: 19084083 },
  },
};

export const NoPreviewFile: Story = {
  args: {
    file: { ...baseFile, id: "file-4", name: "legacy-export.bin", fileType: "bin", size: "4.1 MB", sizeBytes: 4299161, storagePath: null, url: undefined },
  },
};
