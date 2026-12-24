// The emblem from src/assets/logo.png, cropped and shrunk: the full image is 1.1 MB and its
// wordmark can't be read at this size.
import logo from "../assets/logo-mark.png";

// ReadyCA logo. Decorative: it always sits next to the "ReadyCA" wordmark.
export default function BrandMark() {
  return <img className="brand-mark brand-logo" src={logo} alt="" width={38} height={38}/>;
}
