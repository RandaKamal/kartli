import { Metadata } from "next";
import { WhatsNewView } from "./WhatsNewView";

export const metadata: Metadata = {
  title: "Was ist neu? / What's New?",
  description: "Timeline of major kartli features and important fixes.",
};

export default function WhatsNewPage() {
  return <WhatsNewView />;
}
