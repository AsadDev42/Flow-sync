import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "./button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";

const meta: Meta<typeof Card> = {
  title: "UI/Card",
  component: Card,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof Card>;

export const Basic: Story = {
  render: () => (
    <Card style={{ maxWidth: 380 }}>
      <CardContent style={{ paddingTop: 24 }}>
        <p className="text-sm text-muted-foreground">
          A basic M3 card — level 1 elevation on the white theme, hairline border, medium (12px) corner.
        </p>
      </CardContent>
    </Card>
  ),
};

export const WithHeaderAndFooter: Story = {
  render: () => (
    <Card style={{ maxWidth: 380 }}>
      <CardHeader>
        <CardTitle>Project overview</CardTitle>
        <CardDescription>Flow-sync rebuild — Phase 2 foundation.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm">
          Design tokens, a real backend, and Storybook-reviewed components, built flow by flow.
        </p>
      </CardContent>
      <CardFooter style={{ gap: 8 }}>
        <Button>Open project</Button>
        <Button variant="outline">Dismiss</Button>
      </CardFooter>
    </Card>
  ),
};
