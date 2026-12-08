"use client";
import { useRef, useEffect } from "react";
import { mountField } from "../../field/controller";
import { presets } from "../../field/simulation";
import { defaultMaterial } from "../../field/materials";
import { FieldStage } from "../field-stage";
import { useGround } from "./shell";
export default function Preview() {
  const { selected, theme } = useGround(),
    stage = useRef<SVGSVGElement>(null),
    initial = useRef(selected),
    field = useRef<ReturnType<typeof mountField> | null>(null);
  useEffect(() => {
    if (!stage.current) return;
    const f = mountField(
      stage.current,
      initial.current,
      presets["Common Ground"],
      () => {},
    );
    field.current = f;
    return () => {
      f.dispose();
      field.current = null;
    };
  }, []);
  useEffect(() => field.current?.select(selected), [selected]);
  useEffect(
    () => field.current?.setAppearance(defaultMaterial, theme),
    [theme],
  );
  return <FieldStage stageRef={stage} />;
}
