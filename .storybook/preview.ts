import type { Preview } from "@storybook/react";
import { withThemeByClassName } from "@storybook/addon-themes";
import "../src/index.css";
import "../src/styles/tokens.css";
import "../src/styles/interaction-motion.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    // Flow-sync is reviewed in the WHITE (light) M3 theme by default.
    backgrounds: {
      default: "white",
      values: [
        { name: "white", value: "#ffffff" },
        { name: "surface", value: "#fcfcff" },
        { name: "dark", value: "#141318" },
      ],
    },
  },
  decorators: [
    // Light theme is the default; the app uses class-based dark mode.
    withThemeByClassName({
      themes: { light: "", dark: "dark" },
      defaultTheme: "light",
    }),
  ],
};

export default preview;
