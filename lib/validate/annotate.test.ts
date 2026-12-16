import { expect, it } from "vitest";
import { annotateLines } from "./annotate";

it("annotateLines tags elements with their start line and skips fragments", () => {
  const code = `export default function A() {
  return <>
    <Card className="p-4">
      <Button variant="outline" size={"sm"} disabled onClick={() => 1} />
      <p title={x}>Hi</p>
    </Card>
  </>
}`;
  expect(annotateLines(code)).toBe(`export default function A() {
  return <>
    <Card data-dso-line="3" data-dso-name="Card" className="p-4">
      <Button data-dso-line="4" data-dso-name="Button" data-dso-props="variant=outline size=sm disabled=true" variant="outline" size={"sm"} disabled onClick={() => 1} />
      <p data-dso-line="5" data-dso-name="p" data-dso-props="title=…" title={x}>Hi</p>
    </Card>
  </>
}`);
});
