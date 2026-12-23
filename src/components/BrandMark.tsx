import logo from "../assets/CAReady128x.png";

// ReadyCA logo. Decorative: it always sits next to the "ReadyCA" wordmark.
export default function BrandMark() {
  return <img className="brand-mark brand-logo" src={logo} alt="" width={38} height={38}/>;
}
