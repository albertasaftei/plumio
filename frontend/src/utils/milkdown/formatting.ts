import { $remark } from "@milkdown/utils";
import { markSchema } from "./highlight/markSchema";
import { remarkMarkColor } from "./highlight/remarkMarkColor";
import { textColorSchema } from "./textColor/textColorSchema";
import { remarkTextColor } from "./textColor/remarkTextColor";
import { fontFamilySchema } from "./fontFamily/fontFamilySchema";
import { remarkFontFamily } from "./fontFamily/remarkFontFamily";
import { fontSizeSchema } from "./fontSize/fontSizeSchema";
import { remarkFontSize } from "./fontSize/remarkFontSize";

export const formatting = [
  ...$remark("markColor", () => remarkMarkColor),
  ...$remark("textColor", () => remarkTextColor),
  ...$remark("fontFamily", () => remarkFontFamily),
  ...$remark("fontSize", () => remarkFontSize),
  ...markSchema,
  ...textColorSchema,
  ...fontFamilySchema,
  ...fontSizeSchema,
];
