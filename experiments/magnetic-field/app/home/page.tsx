import type { Metadata } from "next";
import { Filaments, Stamp } from "../identity/graphics";
import { SoftJoin } from "../identity/soft-join";
import { HomePrototype } from "./prototype";
import "../identity/fonts.css";
import "./home.css";

export const metadata: Metadata = {
  title: "Home · SlotSync",
  description: "SlotSync Time Canvas homepage prototype.",
};

export default function HomePage() {
  return (
    <HomePrototype
      brand={
        <>
          <Stamp mark="pinch" ink="mono" size={37} />
          <SoftJoin className="tc-wordmark" />
        </>
      }
      clockArt={<Filaments />}
    />
  );
}
