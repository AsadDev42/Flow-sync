import type { Meta, StoryObj } from "@storybook/react";
import ScreenRecorder from "./ScreenRecorder";
import { Button } from "@/components/ui/button";
import { MonitorUp } from "lucide-react";

// NOTE: Actual recording cannot run inside Storybook — getDisplayMedia /
// getUserMedia need a real user gesture and browser permissions, and the
// capture itself is not available in the Storybook iframe environment.
// These stories cover the trigger (idle) state only; exercise the source
// picker, recording controls and save/discard behaviour in the running app.
const meta: Meta<typeof ScreenRecorder> = {
  title: "Recordings/ScreenRecorder",
  component: ScreenRecorder,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ScreenRecorder>;

export const TriggerIcon: Story = {};

export const TriggerButton: Story = {
  args: {
    customTrigger: (
      <Button>
        <MonitorUp className="w-4 h-4 mr-2" /> Record Screen
      </Button>
    ),
  },
};
