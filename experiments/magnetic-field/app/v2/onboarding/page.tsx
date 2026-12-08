import { Stamp } from "../../identity/graphics";
import { Journey } from "./journey";
export default function Page() {
  return <Journey symbol={<Stamp mark="pinch" ink="mono" size={122} />} />;
}
