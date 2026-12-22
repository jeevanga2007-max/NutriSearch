import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="footer footer-with-wave">
      <div className="footer-wave" aria-hidden="true">
        <svg viewBox="0 0 1440 48" preserveAspectRatio="none">
          <path
            d="M0,24 C240,48 480,0 720,24 C960,48 1200,0 1440,24 L1440,48 L0,48 Z"
            fill="currentColor"
          />
        </svg>
      </div>
      <div className="footer-inner">
        Built for SDG 3 (Good Health &amp; Well-being) and SDG 12 (Responsible Consumption) ·{" "}
        Data from{" "}
        <a
          href="https://world.openfoodfacts.org/"
          target="_blank"
          rel="noopener noreferrer"
          className="link-green"
        >
          Open Food Facts
        </a>{" "}
        (
        <a
          href="https://opendatacommons.org/licenses/odbl/"
          target="_blank"
          rel="noopener noreferrer"
          className="link-green"
        >
          ODbL
        </a>
        ) ·{" "}
        <Link to="/add-product.html" className="link-green">
          Add a product
        </Link>
        <div>
          Contact: <a href="mailto:nutrisearch17@gmail.com" className="link-green">nutrisearch17@gmail.com</a>
        </div>
      </div>
    </footer>
  );
}
