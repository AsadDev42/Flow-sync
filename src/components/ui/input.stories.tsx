import type { Meta, StoryObj } from "@storybook/react";
import { Input } from "./input";
import { Label } from "./label";

const meta: Meta<typeof Input> = {
  title: "UI/Input",
  component: Input,
  tags: ["autodocs"],
  argTypes: {
    disabled: { control: "boolean" },
    placeholder: { control: "text" },
    type: { control: "select", options: ["text", "email", "password", "number", "search"] },
  },
  args: { placeholder: "Enter text…" },
};

export default meta;
type Story = StoryObj<typeof Input>;

export const Default: Story = {};

export const Disabled: Story = { args: { disabled: true, value: "Disabled value" } };

export const WithLabel: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: 8, maxWidth: 320 }}>
      <Label htmlFor="story-email">Email</Label>
      <Input {...args} id="story-email" type="email" placeholder="you@company.com" />
    </div>
  ),
};

export const WithError: Story = {
  render: (args) => (
    <div style={{ display: "grid", gap: 8, maxWidth: 320 }}>
      <Label htmlFor="story-error">Workspace name</Label>
      <Input
        {...args}
        id="story-error"
        aria-invalid="true"
        aria-describedby="story-error-message"
        defaultValue="x"
        className="border-destructive focus-visible:ring-destructive"
      />
      <p id="story-error-message" className="text-sm text-destructive">
        Name must be at least 3 characters.
      </p>
    </div>
  ),
};
