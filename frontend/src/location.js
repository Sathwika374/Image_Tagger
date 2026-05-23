export function getLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        console.log("GPS accuracy:", accuracy, "meters");
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&zoom=16&addressdetails=1&accept-language=en`
          );
          const data = await res.json();
          const addr = data.address || {};
          console.log("Raw address:", JSON.stringify(addr));

          const localArea =
            addr.hamlet ||
            addr.village ||
            addr.suburb ||
            addr.neighbourhood ||
            addr.town ||
            addr.city_district ||
            addr.city ||
            addr.county ||
            "";

          const district =
            addr.state_district ||
            addr.district ||
            addr.county ||
            "";

          const state = addr.state || "";
          const country = addr.country || "";
          const pincode = addr.postcode || "";

          const displayParts = [localArea, district, state, country].filter(Boolean);
          const display = [...new Set(displayParts)].join(", ");

          resolve({
            latitude: latitude.toFixed(6),
            longitude: longitude.toFixed(6),
            accuracy: Math.round(accuracy),
            village: addr.village || addr.hamlet || "",
            town: addr.town || "",
            city: addr.city || "",
            county: addr.county || "",
            district,
            state,
            country,
            pincode,
            localArea,
            display,
          });
        } catch(e) {
          console.error("Geocoding error:", e);
          resolve({
            latitude: latitude.toFixed(6),
            longitude: longitude.toFixed(6),
            display: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
          });
        }
      },
      (err) => { console.log("Location error:", err); resolve(null); },
      { timeout: 10000, enableHighAccuracy: true, maximumAge: 0 }
    );
  });
}
