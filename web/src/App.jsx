import { useEffect, useMemo, useState } from "react";
import CropRecommendation from "./CropRecommendation";
import DiseaseDetection from "./DiseaseDetection";
import FertilizerAdvisory from "./FertilizerAdvisory";
import IrrigationAdvisory from "./IrrigationAdvisory";
import Weather from "./Weather";
import YieldReference from "./YieldReference";
import FarmerAssistant from "./FarmerAssistant";
import WeatherDashboard from "./WeatherDashboard";
import { apiUrl } from "./api";
import "./App.css";
import "./Weather.css";

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" /></>,
  sprout: <><path d="M12 21v-9"/><path d="M12 12C5 12 4 7 4 4c5 0 8 2 8 8Z"/><path d="M12 15c0-5 3-8 8-8 0 4-2 8-8 8Z"/></>,
  leaf: <><path d="M20 4c-8 0-14 3-14 10a6 6 0 0 0 6 6c7 0 10-6 8-16Z"/><path d="M4 21c3-6 7-9 13-13"/></>,
  flask: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M8 15h8"/></>,
  water: <><path d="M12 3s7 8 7 12a7 7 0 0 1-14 0c0-4 7-12 7-12Z"/><path d="M9 16a3 3 0 0 0 3 3"/></>,
  chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
  cloud: <><path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 20 11a4 4 0 0 1-1 7Z"/></>,
  camera: <><path d="M4 7h4l2-2h4l2 2h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3"/></>,
  robot: <><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 3v4M8 12h.1M16 12h.1M9 16h6M2 11v5M22 11v5"/><circle cx="12" cy="3" r="1"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
  arrow: <><path d="M4 12h15M13 6l6 6-6 6"/></>,
  book: <><path d="M4 5a3 3 0 0 1 3-3h13v18H7a3 3 0 0 0-3 3z"/><path d="M4 5v18M8 6h8M8 10h8"/></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
  close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  check: <><path d="m5 12 4 4L19 6"/></>,
};

function Icon({ name, size = 20, className = "" }) {
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name]}</svg>;
}

const services = [
  { page: "Crop Recommendation", title: "Crop recommendation", desc: "Match your soil readings with crops suited to the conditions.", icon: "sprout", image: "crop" },
  { page: "Disease Detection", title: "Plant disease detection", desc: "Upload a leaf photo and view the model’s top predictions.", icon: "camera", image: "disease" },
  { page: "Fertilizer Advisory", title: "Fertilizer advisory", desc: "Review a preliminary NPK and soil pH screening.", icon: "flask", image: "fertilizer" },
  { page: "Irrigation", title: "Irrigation advisory", desc: "Screen field conditions with recent rainfall and soil moisture.", icon: "water", image: "irrigation" },
  { page: "Yield Reference", title: "Yield reference", desc: "Compare recent India-wide historical yield observations.", icon: "chart", image: "yield" },
];

const navItems = [
  { page: "Dashboard", title: "Overview", icon: "home" },
  { page: "Crop Recommendation", title: "Crop recommendation", icon: "sprout" },
  { page: "Disease Detection", title: "Disease detection", icon: "camera" },
  { page: "Fertilizer Advisory", title: "Fertilizer advisory", icon: "flask" },
  { page: "Irrigation", title: "Irrigation advisory", icon: "water" },
  { page: "Yield Reference", title: "Yield reference", icon: "chart" },
  { page: "Weather", title: "Weather", icon: "cloud" },
];

function App() {
  const [crops, setCrops] = useState([]);
  const [apiStatus, setApiStatus] = useState("Connecting to advisory services");
  const [selectedPage, setSelectedPage] = useState("Dashboard");
  const [search, setSearch] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    fetch(apiUrl("/crops"))
      .then(response => { if (!response.ok) throw new Error("API request failed"); return response.json(); })
      .then(data => { setCrops(data.crops); setApiStatus("Advisory services connected"); })
      .catch(() => setApiStatus("Backend unavailable — services may not respond"));
  }, []);

  const navigateTo = page => {
    setSelectedPage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const visibleCrops = useMemo(() => crops.filter(crop => crop.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8), [crops, search]);
  const pageTitle = selectedPage === "Dashboard" ? "Your farm overview" : selectedPage === "Disease Detection" ? "Plant disease detection" : selectedPage;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
      <button className="brand" onClick={() => navigateTo("Dashboard")} aria-label="AgriSmart home">
        <span className="brand-mark"><Icon name="leaf" size={24}/></span><span className="brand-copy"><strong>AgriSmart</strong><small>SMART FARMING</small></span>
      </button>
      <div className="sidebar-label">WORKSPACE</div>
      <nav className="sidebar-nav" aria-label="Main navigation">
        {navItems.map(item => <button key={item.page} className={`nav-item ${selectedPage === item.page ? "active" : ""}`} onClick={() => navigateTo(item.page)} aria-current={selectedPage === item.page ? "page" : undefined}><Icon name={item.icon}/><span>{item.title}</span></button>)}
      </nav>
      <div className="sidebar-note"><span className="online-dot"/><div><strong>{apiStatus.includes("connected") ? "Services online" : "Local advisory"}</strong><small>Use verified field inputs</small></div></div>
      <div className="sidebar-footer"><span className="profile-mark">F</span><div><strong>Farmer workspace</strong><small>AgriSmart advisory</small></div></div>
    </aside>

    {mobileMenuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)}/>}

    <main className="main-content">
      <header className="topbar">
        <button className="mobile-menu-toggle" aria-label="Open navigation" onClick={() => setMobileMenuOpen(true)}><Icon name="menu"/></button>
        <div className="page-context"><span>AGRISMART / {selectedPage.toUpperCase()}</span><h1>{pageTitle}</h1></div>
        <label className="global-search"><Icon name="search"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search supported crops" aria-label="Search supported crops"/><kbd>⌕</kbd></label>
        <div className="top-profile"><span className="profile-mark">F</span><span>Farmer</span></div>
      </header>

      {selectedPage === "Dashboard" ? <div className="dashboard-page">
        <div className="dashboard-grid">
          <section className="hero-panel">
            <div className="hero-copy"><span className="eyebrow"><span className="eyebrow-line"/>SMART AGRICULTURE, MADE PRACTICAL</span><h2>Grow with confidence.<br/><em>Plan with better insight.</em></h2><p>Practical crop, soil and plant guidance in one place. Start with your field conditions and explore the tools built for your next decision.</p><button className="button-primary" onClick={() => navigateTo("Crop Recommendation")}>Explore crop tools <Icon name="arrow" size={18}/></button></div>
            <div className="hero-art" role="img" aria-label="Illustrated sunrise over green crop rows"><div className="sun-disc"/><div className="hill hill-back"/><div className="hill hill-mid"/><div className="hill hill-front"/><div className="crop-lines"/><div className="hero-tag"><Icon name="sprout" size={17}/> Built around your field</div></div>
          </section>

          <aside className="today-panel">
            <div className="panel-heading"><div><span className="panel-kicker">FIELD NOTES</span><h2>Small steps, better seasons</h2></div><span className="leaf-badge"><Icon name="leaf"/></span></div>
            <div className="tip-list"><div className="tip-item"><span className="tip-number">01</span><p>Use a recent soil test when reviewing nutrient guidance.</p></div><div className="tip-item"><span className="tip-number">02</span><p>Check leaves in good light before uploading a photo.</p></div><div className="tip-item"><span className="tip-number">03</span><p>Compare rainfall with root-zone moisture before irrigation.</p></div></div>
            <button className="text-link" onClick={() => navigateTo("Weather")}>Check local weather <Icon name="arrow" size={16}/></button>
          </aside>
        </div>

        <section className="overview-strip" aria-label="Available agriculture data">
          <article className="overview-item"><span className="overview-icon icon-green"><Icon name="sprout"/></span><div><strong>{crops.length || "—"}</strong><span>Supported crops</span></div></article>
          <article className="overview-item"><span className="overview-icon icon-lime"><Icon name="leaf"/></span><div><strong>38</strong><span>Disease model classes</span></div></article>
          <article className="overview-item"><span className="overview-icon icon-sand"><Icon name="chart"/></span><div><strong>96</strong><span>FAOSTAT crop categories</span></div></article>
          <article className="overview-item"><span className="overview-icon icon-blue"><Icon name="cloud"/></span><div><strong>5 days</strong><span>Location forecast available</span></div></article>
        </section>

        <WeatherDashboard onOpenWeather={() => navigateTo("Weather")}/>

        <section className="services-section" id="services">
          <div className="section-heading"><div><span className="panel-kicker">TOOLS FOR YOUR NEXT DECISION</span><h2>Explore farm services</h2><p>Choose a tool to open its working advisory flow.</p></div><span className="section-count">{services.length} SERVICES</span></div>
          <div className="services-grid">{services.map(service => <article className={`service-card service-${service.image}`} key={service.page}>
            <button className="service-card-action" onClick={() => navigateTo(service.page)} aria-label={`Open ${service.title}`}><span className="service-art"><Icon name={service.icon} size={34}/></span><span className="service-copy"><strong>{service.title}</strong><small>{service.desc}</small><span className="service-link">Open tool <Icon name="arrow" size={16}/></span></span></button>
          </article>)}</div>
        </section>

        <div className="lower-grid">
          <section className="supported-panel"><div className="section-heading compact"><div><span className="panel-kicker">MODEL INPUT CATALOG</span><h2>Supported crops</h2></div><span className="catalog-count">{crops.length} crops</span></div>
            {search && <p className="search-hint">Showing matches for “{search}”</p>}
            <div className="crop-chip-list">{visibleCrops.map((crop, index) => <span className={`crop-chip crop-chip-${index % 4}`} key={crop}><Icon name={index % 2 ? "leaf" : "sprout"} size={17}/>{crop}</span>)}{!visibleCrops.length && <span className="no-crops">{crops.length ? "No matching crops." : "Crop list is unavailable while the backend is offline."}</span>}</div>
          </section>
          <section className="impact-panel"><span className="panel-kicker">DESIGNED FOR PRACTICAL USE</span><h2>Clear tools for real field questions.</h2><div className="impact-points"><div><span className="impact-mark"><Icon name="check"/></span><p>Model-based crop suggestions</p></div><div><span className="impact-mark"><Icon name="check"/></span><p>Image-based disease predictions</p></div><div><span className="impact-mark"><Icon name="check"/></span><p>Advisories with limitations stated</p></div></div></section>
        </div>
      </div> : <div className="service-page-wrap">
        {selectedPage === "Crop Recommendation" && <CropRecommendation onOpenWeather={() => navigateTo("Weather")}/>}
        {selectedPage === "Disease Detection" && <DiseaseDetection/>}
        {selectedPage === "Fertilizer Advisory" && <FertilizerAdvisory/>}
        {selectedPage === "Irrigation" && <IrrigationAdvisory/>}
        {selectedPage === "Weather" && <Weather/>}
        {selectedPage === "Yield Reference" && <YieldReference/>}
      </div>}
      <footer className="site-footer"><span>© 2026 AgriSmart</span><span>Field guidance is informative; local conditions matter.</span></footer>
    </main>

    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">{navItems.slice(0, 5).map(item => <button key={item.page} className={selectedPage === item.page ? "active" : ""} onClick={() => navigateTo(item.page)} aria-label={item.title}><Icon name={item.icon} size={19}/><small>{item.page === "Dashboard" ? "Home" : item.page === "Crop Recommendation" ? "Crops" : item.page === "Disease Detection" ? "Disease" : item.page === "Fertilizer Advisory" ? "Soil" : "Water"}</small></button>)}</nav>
    <FarmerAssistant/>
  </div>;
}

export default App;
