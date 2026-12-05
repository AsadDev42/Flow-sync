import type { Meta, StoryObj } from "@storybook/react";
import RecordingCard, { type RecordingNode } from "./RecordingCard";

const noop = () => {};

const baseRecording: RecordingNode = {
  id: "rec-1",
  name: "Onboarding walkthrough.webm",
  size: "12.4 MB",
  date: "12/5/2026",
  url: undefined,
  storagePath: null,
  duration: "3:24",
};

const meta: Meta<typeof RecordingCard> = {
  title: "Recordings/RecordingCard",
  component: RecordingCard,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 320 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    onPlay: noop,
    onDownload: noop,
    onShare: noop,
    onMove: noop,
    onDelete: noop,
  },
};

export default meta;
type Story = StoryObj<typeof RecordingCard>;

export const Default: Story = { args: { recording: baseRecording } };

export const WithDuration: Story = {
  args: { recording: { ...baseRecording, id: "rec-2", name: "Sprint review.webm", duration: "47:05" } },
};

export const NoPreview: Story = {
  args: {
    recording: { ...baseRecording, id: "rec-3", name: "Seed recording.webm", storagePath: null, url: undefined, duration: undefined },
  },
};
