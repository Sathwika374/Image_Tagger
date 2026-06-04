import { useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { resizeImage } from "./resize";
import { getImageUrl } from "./utils";
import { getLocation } from "./location";
import { getFileError } from "./uploadHandler";

const API = import.meta.env.VITE_API_URL;
const USER_ID = import.meta.env.VITE_USER_ID;

async function fetchImages(filters = {}) {
  const body = { userId: USER_ID };
  if (filters.query) body.query = filters.query;
  if (filters.date) body.date = filters.date;
  if (filters.location) body.location = filters.location;
  const res = await fetch(`${API}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return Array.isArray(data.items) ? data.items : [];
}

function getCurrentDateTime() {
  const now = new Date();
  return {
    date: now.toLocaleDateString("en-IN", { day:"2-digit", month:"2-digit", year:"numeric" }),
    time: now.toLocaleTimeString("en-IN", { hour:"2-digit", minute:"2-digit", hour12:true }),
    timestamp: now.toISOString(),
    day: now.toLocaleDateString("en-IN", { weekday:"long" }),
    month: now.toLocaleDateString("en-IN", { month:"long" }),
    year: now.getFullYear().toString(),
    isoDate: now.toISOString().split("T")[0],
  };
}

export default function App() {
  const [tab, setTab] = useState("upload");
  const [locationData, setLocationData] = useState(null);
  const [locationStatus, setLocationStatus] = useState("detecting");

  useEffect(() => {
    setLocationStatus("detecting");
    getLocation().then(loc => {
      if (loc) { setLocationData(loc); setLocationStatus("found"); }
      else setLocationStatus("denied");
    });
  }, []);

  return (
    <div style={{maxWidth:"960px",margin:"0 auto",padding:"20px",
      fontFamily:"'Segoe UI',sans-serif",background:"#F8FAFC",minHeight:"100vh"}}>
      <div style={{background:"linear-gradient(135deg,#1D4ED8,#7C3AED)",
        borderRadius:"16px",padding:"20px 24px",marginBottom:"24px",color:"white"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <h1 style={{margin:0,fontSize:"26px",fontWeight:"700"}}>🏷️ Image Tagger</h1>
            <p style={{margin:"4px 0 0",opacity:0.8,fontSize:"12px"}}>
              AI-powered document & photo organizer
            </p>
          </div>
          <div style={{textAlign:"right",fontSize:"12px"}}>
            {locationStatus==="detecting" && <span>📍 Detecting...</span>}
            {locationStatus==="found" && locationData && (
              <div>
                <div style={{fontWeight:"600",fontSize:"13px"}}>
                  📍 {locationData.localArea || locationData.display}
                </div>
                <div style={{opacity:0.75,fontSize:"11px"}}>
                  {locationData.district || locationData.state}
                </div>
              </div>
            )}
            {locationStatus==="denied" && (
              <span style={{opacity:0.75}}>📍 Location unavailable</span>
            )}
          </div>
        </div>
      </div>

      <div style={{display:"flex",gap:"8px",marginBottom:"24px",background:"white",
        borderRadius:"12px",padding:"6px",boxShadow:"0 1px 3px rgba(0,0,0,0.1)"}}>
        {["upload","gallery"].map(t=>(
          <button key={t} onClick={()=>setTab(t)}
            style={{flex:1,padding:"10px",borderRadius:"8px",border:"none",
              cursor:"pointer",background:tab===t?"#1D4ED8":"transparent",
              color:tab===t?"white":"#6B7280",fontWeight:tab===t?"600":"400",
              fontSize:"14px",transition:"all 0.2s"}}>
            {t==="upload"?"📤 Upload":"🖼️ Gallery"}
          </button>
        ))}
      </div>

      {tab==="upload" && (
        <UploadTab setTab={setTab} locationData={locationData} locationStatus={locationStatus} />
      )}
      {tab==="gallery" && <GalleryTab />}
    </div>
  );
}

function UploadTab({ setTab, locationData, locationStatus }) {
  const [uploads, setUploads] = useState([]);
  const uploadingRef = useRef(new Set());
  const queryClient = useQueryClient();

  const handleFiles = async (files) => {
    const dateTime = getCurrentDateTime();

    for (const file of Array.from(files)) {
      const fileKey = `${file.name}_${file.size}_${file.lastModified}`;
      if (uploadingRef.current.has(fileKey)) continue;

      const fileError = getFileError(file);
      if (fileError) {
        const id = Date.now() + Math.random();
        setUploads(prev => [...prev, {
          id, name: file.name, status: "error",
          errorMsg: fileError, location: "", dateTime: ""
        }]);
        continue;
      }

      uploadingRef.current.add(fileKey);
      const id = Date.now() + Math.random();
      setUploads(prev => [...prev, {
        id, name: file.name, status: "uploading",
        location: locationData?.display || "Location unavailable",
        dateTime: `${dateTime.date} ${dateTime.time}`
      }]);

      try {
        const resized = await resizeImage(file, 2000);
        console.log(`${file.name}: ${(file.size/1024).toFixed(0)}KB → ${(resized.size/1024).toFixed(0)}KB`);

        const params = new URLSearchParams({
          userId: USER_ID,
          fileName: resized.name || file.name,
          uploadDate: dateTime.date,
          uploadTime: dateTime.time,
          uploadTimestamp: dateTime.timestamp,
          uploadDay: dateTime.day,
          uploadMonth: dateTime.month,
          uploadYear: dateTime.year,
          uploadIsoDate: dateTime.isoDate,
          locationVillage: locationData?.village || "",
          locationTown: locationData?.town || "",
          locationCity: locationData?.city || "",
          locationCounty: locationData?.county || "",
          locationDistrict: locationData?.district || "",
          locationState: locationData?.state || "",
          locationCountry: locationData?.country || "",
          locationPincode: locationData?.pincode || "",
          locationLocalArea: locationData?.localArea || "",
          locationDisplay: locationData?.display || "",
          latitude: locationData?.latitude || "",
          longitude: locationData?.longitude || "",
        });

        const res = await fetch(`${API}/upload-url?${params}`);
        const data = await res.json();

        await fetch(data.uploadUrl, {
          method: "PUT",
          body: resized,
          headers: { "Content-Type": "image/jpeg" }
        });

        setUploads(prev => prev.map(u =>
          u.id===id ? {...u, status:"processing"} : u
        ));
        setTimeout(() => {
          setUploads(prev => prev.map(u =>
            u.id===id ? {...u, status:"done"} : u
          ));
          uploadingRef.current.delete(fileKey);
          queryClient.invalidateQueries(["images"]);
        }, 10000);

      } catch(e) {
        console.error(e);
        setUploads(prev => prev.map(u =>
          u.id===id ? {...u, status:"error", errorMsg: e.message} : u
        ));
        uploadingRef.current.delete(fileKey);
      }
    }
  };

  return (
    <div>
      <div style={{background:"white",borderRadius:"12px",padding:"14px",
        marginBottom:"16px",boxShadow:"0 1px 3px rgba(0,0,0,0.1)",
        display:"flex",alignItems:"center",gap:"12px"}}>
        <div style={{fontSize:"24px"}}>📍</div>
        <div style={{flex:1}}>
          <div style={{fontSize:"11px",color:"#9CA3AF",marginBottom:"2px"}}>Upload Location</div>
          {locationStatus==="detecting" && (
            <div style={{fontSize:"13px",color:"#D97706"}}>⏳ Detecting your location...</div>
          )}
          {locationStatus==="found" && locationData && (
            <div style={{fontSize:"13px",fontWeight:"600",color:"#15803D"}}>
              ✅ {locationData.display}
            </div>
          )}
          {locationStatus==="denied" && (
            <div style={{fontSize:"13px",color:"#DC2626"}}>
              ❌ Allow location access in browser for location tagging
            </div>
          )}
        </div>
      </div>

      <div style={{background:"#EFF4FF",border:"1px solid #BFCFFF",borderRadius:"10px",
        padding:"10px 14px",marginBottom:"12px",fontSize:"12px",color:"#1D4ED8"}}>
        ✅ Supported: <strong>JPG, JPEG, PNG, WEBP, GIF, BMP</strong> &nbsp;|&nbsp;
        ❌ Not supported: PDF, DOC, MP4, etc.
      </div>

      <div onDragOver={e=>e.preventDefault()}
        onDrop={e=>{e.preventDefault();handleFiles(e.dataTransfer.files);}}
        style={{border:"2px dashed #CBD5E1",borderRadius:"12px",padding:"48px 20px",
          textAlign:"center",background:"white",position:"relative",cursor:"pointer",
          boxShadow:"0 1px 3px rgba(0,0,0,0.1)"}}>
        <input type="file" multiple
          accept="image/jpeg,image/jpg,image/png,image/gif,image/bmp,image/webp"
          onChange={e=>{handleFiles(e.target.files);e.target.value="";}}
          style={{position:"absolute",inset:0,opacity:0,cursor:"pointer",
            width:"100%",height:"100%"}} />
        <div style={{fontSize:"48px",marginBottom:"12px"}}>📁</div>
        <p style={{fontSize:"18px",fontWeight:"600",color:"#1F2937",marginBottom:"6px"}}>
          Drop images here or click to browse
        </p>
        <p style={{color:"#6B7280",fontSize:"13px"}}>
          WEBP files are automatically converted to JPG • Max 10MB per file
        </p>
      </div>

      <div style={{marginTop:"16px"}}>
        {[...uploads].reverse().map(u=>(
          <div key={u.id} style={{background:"white",border:`1px solid ${
            u.status==="error"?"#FECACA":u.status==="done"?"#BBF7D0":"#E5E7EB"}`,
            borderRadius:"10px",padding:"14px 16px",marginBottom:"8px",
            boxShadow:"0 1px 2px rgba(0,0,0,0.05)"}}>
            <div style={{display:"flex",justifyContent:"space-between",
              alignItems:"center",marginBottom:"4px"}}>
              <span style={{fontSize:"13px",fontWeight:"600",maxWidth:"60%",
                overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                {u.name}
              </span>
              <span style={{fontSize:"12px",fontWeight:"600",padding:"3px 10px",
                borderRadius:"20px",
                background:u.status==="done"?"#F0FDF4":u.status==="error"?"#FEF2F2":"#FFF7ED",
                color:u.status==="done"?"#15803D":u.status==="error"?"#DC2626":"#D97706"}}>
                {u.status==="uploading"?"⏳ Uploading"
                  :u.status==="processing"?"⚡ AI Analyzing"
                  :u.status==="done"?"✅ Indexed!"
                  :"❌ Failed"}
              </span>
            </div>
            {u.status==="error" && u.errorMsg && (
              <div style={{fontSize:"12px",color:"#DC2626",marginBottom:"4px"}}>
                {u.errorMsg}
              </div>
            )}
            {u.status!=="error" && (
              <div style={{display:"flex",gap:"16px",fontSize:"11px",color:"#9CA3AF"}}>
                <span>🕐 {u.dateTime}</span>
                <span>📍 {u.location}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {uploads.some(u=>u.status==="done") && (
        <button onClick={()=>setTab("gallery")}
          style={{width:"100%",marginTop:"12px",padding:"12px",background:"#1D4ED8",
            color:"white",border:"none",borderRadius:"10px",cursor:"pointer",
            fontSize:"14px",fontWeight:"600"}}>
          View in Gallery →
        </button>
      )}
    </div>
  );
}

function GalleryTab() {
  const [textSearch, setTextSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [locationSearch, setLocationSearch] = useState("");
  const [activeFilters, setActiveFilters] = useState({});
  const [selected, setSelected] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const queryClient = useQueryClient();

  const { data: images = [], isLoading, refetch } = useQuery({
    queryKey: ["images", activeFilters],
    queryFn: () => fetchImages(activeFilters),
    staleTime: 10000,
  });

  const applySearch = () => {
    const filters = {};
    if (textSearch.trim()) filters.query = textSearch.trim();
    if (selectedDate) filters.date = selectedDate;
    if (locationSearch.trim()) filters.location = locationSearch.trim();
    setActiveFilters(filters);
  };

  const clearAll = () => {
    setTextSearch(""); setSelectedDate(""); setLocationSearch("");
    setActiveFilters({});
  };

  const deleteImage = async (img) => {
    if (!window.confirm(`Delete "${img.fileName}"?`)) return;
    setDeleting(img.imageId);
    try {
      const res = await fetch(`${API}/delete`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({userId:img.userId,imageId:img.imageId,s3Key:img.s3Key})
      });
      const data = await res.json();
      if (data.success) {
        queryClient.setQueryData(["images",activeFilters],
          (old=[])=>old.filter(i=>i.imageId!==img.imageId));
        if (selected?.imageId===img.imageId) setSelected(null);
      }
    } catch(e) { alert("Delete failed"); }
    setDeleting(null);
  };

  const downloadImage = (img) => {
    const a = document.createElement("a");
    a.href = getImageUrl(img.s3Key);
    a.download = img.fileName;
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const hasActiveFilters = Object.keys(activeFilters).length > 0;

  return (
    <div>
      {selected && (
        <div onClick={()=>setSelected(null)}
          style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:100,
            display:"flex",alignItems:"center",justifyContent:"center",padding:"20px"}}>
          <div onClick={e=>e.stopPropagation()}
            style={{background:"white",borderRadius:"20px",padding:"24px",
              maxWidth:"600px",width:"100%",maxHeight:"90vh",overflowY:"auto",
              boxShadow:"0 25px 50px rgba(0,0,0,0.3)"}}>
            <img src={getImageUrl(selected.s3Key)} alt={selected.fileName}
              style={{width:"100%",borderRadius:"12px",maxHeight:"300px",
                objectFit:"contain",background:"#F3F4F6"}}
              onError={e=>e.target.style.display="none"} />
            <div style={{marginTop:"16px"}}>
              <h3 style={{margin:"0 0 6px",fontSize:"16px"}}>{selected.fileName}</h3>
              <span style={{display:"inline-block",padding:"3px 12px",background:"#EFF4FF",
                color:"#1D4ED8",borderRadius:"20px",fontSize:"12px",
                fontWeight:"600",marginBottom:"12px"}}>
                📄 {selected.docType}
              </span>
              {JSON.parse(selected.celebrities||"[]").length > 0 && (
                <div style={{background:"#FFF7ED",border:"1px solid #FED7AA",
                  borderRadius:"8px",padding:"8px 12px",marginBottom:"10px"}}>
                  <span style={{fontSize:"12px",color:"#D97706",fontWeight:"600"}}>
                    ⭐ Celebrity: {JSON.parse(selected.celebrities).join(", ")}
                  </span>
                </div>
              )}
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",
                gap:"8px",marginBottom:"12px"}}>
                {selected.uploadDateStr && (
                  <div style={{background:"#F8FAFC",borderRadius:"8px",padding:"10px"}}>
                    <div style={{fontSize:"11px",color:"#9CA3AF",marginBottom:"2px"}}>📅 Date</div>
                    <div style={{fontSize:"13px",fontWeight:"500"}}>{selected.uploadDateStr}</div>
                  </div>
                )}
                {selected.uploadTime && (
                  <div style={{background:"#F8FAFC",borderRadius:"8px",padding:"10px"}}>
                    <div style={{fontSize:"11px",color:"#9CA3AF",marginBottom:"2px"}}>🕐 Time</div>
                    <div style={{fontSize:"13px",fontWeight:"500"}}>{selected.uploadTime}</div>
                  </div>
                )}
                {selected.locationDisplay && (
                  <div style={{background:"#F8FAFC",borderRadius:"8px",
                    padding:"10px",gridColumn:"1/-1"}}>
                    <div style={{fontSize:"11px",color:"#9CA3AF",marginBottom:"2px"}}>📍 Location</div>
                    <div style={{fontSize:"13px",fontWeight:"500"}}>{selected.locationDisplay}</div>
                  </div>
                )}
              </div>
              <div style={{display:"flex",flexWrap:"wrap",gap:"6px",marginBottom:"16px"}}>
                {(selected.tags||[]).slice(0,12).map(tag=>(
                  <span key={tag} style={{fontSize:"11px",padding:"3px 10px",
                    borderRadius:"20px",background:"#EFF4FF",color:"#1D4ED8",
                    border:"1px solid #BFCFFF"}}>{tag}</span>
                ))}
              </div>
            </div>
            <div style={{display:"flex",gap:"10px"}}>
              <button onClick={()=>downloadImage(selected)}
                style={{flex:1,padding:"10px",background:"#1D4ED8",color:"white",
                  border:"none",borderRadius:"10px",cursor:"pointer",
                  fontSize:"14px",fontWeight:"600"}}>⬇️ Download</button>
              <button onClick={()=>deleteImage(selected)}
                disabled={deleting===selected.imageId}
                style={{flex:1,padding:"10px",background:"#FEF2F2",color:"#DC2626",
                  border:"1px solid #FECACA",borderRadius:"10px",
                  cursor:"pointer",fontSize:"14px"}}>
                {deleting===selected.imageId?"Deleting...":"🗑️ Delete"}
              </button>
              <button onClick={()=>setSelected(null)}
                style={{padding:"10px 16px",background:"#F3F4F6",border:"none",
                  borderRadius:"10px",cursor:"pointer",fontSize:"16px"}}>✕</button>
            </div>
          </div>
        </div>
      )}

      <div style={{background:"white",borderRadius:"12px",padding:"16px",
        marginBottom:"16px",boxShadow:"0 1px 3px rgba(0,0,0,0.1)"}}>
        <div style={{display:"flex",gap:"8px",marginBottom:"12px"}}>
          <input placeholder="🔍 Search by name, document type, tags..."
            value={textSearch} onChange={e=>setTextSearch(e.target.value)}
            onKeyDown={e=>e.key==="Enter"&&applySearch()}
            style={{flex:1,padding:"10px 14px",borderRadius:"10px",
              border:"1px solid #E5E7EB",fontSize:"14px",outline:"none"}} />
          <button onClick={()=>setShowFilters(!showFilters)}
            style={{padding:"10px 14px",
              background:showFilters?"#1D4ED8":"#F3F4F6",
              color:showFilters?"white":"#374151",
              border:"1px solid #E5E7EB",borderRadius:"10px",
              cursor:"pointer",fontSize:"13px",fontWeight:"500",whiteSpace:"nowrap"}}>
            ⚙️ Date & Location
            {hasActiveFilters&&` (${Object.keys(activeFilters).length})`}
          </button>
        </div>

        {showFilters && (
          <div style={{borderTop:"1px solid #F3F4F6",paddingTop:"14px",
            display:"grid",gridTemplateColumns:"1fr 1fr",gap:"14px"}}>
            <div>
              <label style={{display:"block",fontSize:"12px",fontWeight:"700",
                color:"#374151",marginBottom:"8px"}}>📅 Filter by Date</label>
              <input type="date" value={selectedDate}
                onChange={e=>setSelectedDate(e.target.value)}
                max={new Date().toISOString().split("T")[0]}
                style={{width:"100%",padding:"10px 12px",borderRadius:"10px",
                  border:"1px solid #E5E7EB",fontSize:"14px",cursor:"pointer",
                  boxSizing:"border-box",color:"#1F2937"}} />
              {selectedDate && (
                <button onClick={()=>setSelectedDate("")}
                  style={{marginTop:"6px",fontSize:"11px",color:"#DC2626",
                    background:"none",border:"none",cursor:"pointer",padding:0}}>
                  ✕ Clear date
                </button>
              )}
            </div>
            <div>
              <label style={{display:"block",fontSize:"12px",fontWeight:"700",
                color:"#374151",marginBottom:"8px"}}>📍 Filter by Location</label>
              <input placeholder="City, town, village, state..."
                value={locationSearch} onChange={e=>setLocationSearch(e.target.value)}
                style={{width:"100%",padding:"10px 12px",borderRadius:"10px",
                  border:"1px solid #E5E7EB",fontSize:"14px",boxSizing:"border-box"}} />
              {locationSearch && (
                <button onClick={()=>setLocationSearch("")}
                  style={{marginTop:"6px",fontSize:"11px",color:"#DC2626",
                    background:"none",border:"none",cursor:"pointer",padding:0}}>
                  ✕ Clear location
                </button>
              )}
            </div>
          </div>
        )}

        <div style={{display:"flex",gap:"8px",marginTop:"12px"}}>
          <button onClick={applySearch}
            style={{flex:1,padding:"10px",background:"#1D4ED8",color:"white",
              border:"none",borderRadius:"10px",cursor:"pointer",
              fontSize:"14px",fontWeight:"600"}}>🔍 Search</button>
          <button onClick={clearAll}
            style={{padding:"10px 20px",background:"#F3F4F6",color:"#6B7280",
              border:"1px solid #E5E7EB",borderRadius:"10px",
              cursor:"pointer",fontSize:"14px"}}>Clear All</button>
          <button onClick={()=>refetch()}
            style={{padding:"10px 14px",background:"#F0FDF4",color:"#15803D",
              border:"1px solid #BBF7D0",borderRadius:"10px",
              cursor:"pointer",fontSize:"16px"}}>🔄</button>
        </div>

        {hasActiveFilters && (
          <div style={{marginTop:"10px",display:"flex",flexWrap:"wrap",gap:"6px"}}>
            {activeFilters.query && (
              <span style={{padding:"4px 10px",background:"#EFF4FF",color:"#1D4ED8",
                borderRadius:"20px",fontSize:"12px",fontWeight:"500"}}>
                🔍 "{activeFilters.query}"
              </span>
            )}
            {activeFilters.date && (
              <span style={{padding:"4px 10px",background:"#F0FDF4",color:"#15803D",
                borderRadius:"20px",fontSize:"12px",fontWeight:"500"}}>
                📅 {activeFilters.date}
              </span>
            )}
            {activeFilters.location && (
              <span style={{padding:"4px 10px",background:"#FFF7ED",color:"#D97706",
                borderRadius:"20px",fontSize:"12px",fontWeight:"500"}}>
                📍 {activeFilters.location}
              </span>
            )}
          </div>
        )}
      </div>

      <div style={{display:"flex",justifyContent:"space-between",
        alignItems:"center",marginBottom:"12px"}}>
        <span style={{fontSize:"13px",color:"#6B7280",fontWeight:"500"}}>
          {isLoading?"Loading...":
            `${images.length} image${images.length!==1?"s":""} found`}
        </span>
      </div>

      {isLoading && (
        <div style={{textAlign:"center",padding:"40px",color:"#6B7280"}}>
          <div style={{fontSize:"32px",marginBottom:"8px"}}>⏳</div>
          <p>Loading your images...</p>
        </div>
      )}

      <div style={{display:"grid",
        gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:"14px"}}>
        {images.map(img=>(
          <div key={img.imageId}
            style={{background:"white",border:"1px solid #E5E7EB",
              borderRadius:"12px",overflow:"hidden",
              boxShadow:"0 1px 3px rgba(0,0,0,0.08)",
              transition:"transform 0.2s,box-shadow 0.2s"}}
            onMouseEnter={e=>{
              e.currentTarget.style.transform="translateY(-3px)";
              e.currentTarget.style.boxShadow="0 8px 20px rgba(0,0,0,0.12)";
            }}
            onMouseLeave={e=>{
              e.currentTarget.style.transform="none";
              e.currentTarget.style.boxShadow="0 1px 3px rgba(0,0,0,0.08)";
            }}>
            <div style={{height:"155px",background:"#F3F4F6",overflow:"hidden",
              position:"relative",cursor:"pointer"}}
              onClick={()=>setSelected(img)}>
              <img src={getImageUrl(img.s3Key)} alt={img.fileName}
                style={{width:"100%",height:"100%",objectFit:"cover"}}
                onError={e=>{e.target.style.display="none";}} />
              <div style={{position:"absolute",top:"8px",right:"8px",
                background:"rgba(29,78,216,0.9)",color:"white",
                borderRadius:"8px",padding:"3px 8px",
                fontSize:"11px",fontWeight:"600"}}>
                {img.docType}
                {JSON.parse(img.celebrities||"[]").length>0?" ⭐":""}
              </div>
            </div>
            <div style={{padding:"12px"}}>
              <div style={{fontSize:"13px",marginBottom:"4px",overflow:"hidden",
                textOverflow:"ellipsis",whiteSpace:"nowrap",
                fontWeight:"600",color:"#1F2937"}}>
                {img.fileName}
              </div>
              {img.locationDisplay && (
                <div style={{fontSize:"11px",color:"#6B7280",marginBottom:"2px",
                  display:"flex",alignItems:"center",gap:"3px"}}>
                  <span>📍</span>
                  <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {img.locationDisplay}
                  </span>
                </div>
              )}
              {img.uploadDateStr && (
                <div style={{fontSize:"11px",color:"#6B7280",marginBottom:"6px"}}>
                  🕐 {img.uploadDateStr} {img.uploadTime}
                </div>
              )}
              <div style={{display:"flex",flexWrap:"wrap",gap:"4px",marginBottom:"8px"}}>
                {(img.tags||[]).slice(0,3).map(tag=>(
                  <span key={tag} style={{fontSize:"10px",padding:"2px 7px",
                    borderRadius:"4px",background:"#EFF4FF",color:"#1D4ED8",
                    fontWeight:"500"}}>{tag}</span>
                ))}
              </div>
              <div style={{display:"flex",gap:"6px"}}>
                <button onClick={()=>downloadImage(img)}
                  style={{flex:1,padding:"7px",background:"#F0FDF4",color:"#15803D",
                    border:"1px solid #BBF7D0",borderRadius:"8px",
                    cursor:"pointer",fontSize:"12px",fontWeight:"500"}}>
                  ⬇️ Download
                </button>
                <button onClick={()=>deleteImage(img)}
                  disabled={deleting===img.imageId}
                  style={{flex:1,padding:"7px",background:"#FEF2F2",color:"#DC2626",
                    border:"1px solid #FECACA",borderRadius:"8px",
                    cursor:"pointer",fontSize:"12px",fontWeight:"500"}}>
                  {deleting===img.imageId?"...":"🗑️ Delete"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {!isLoading && images.length===0 && (
        <div style={{textAlign:"center",padding:"60px 20px",color:"#6B7280"}}>
          <div style={{fontSize:"64px",marginBottom:"16px"}}>🔍</div>
          <p style={{fontSize:"18px",color:"#374151",fontWeight:"600",marginBottom:"8px"}}>
            No images found
          </p>
          <p style={{fontSize:"14px"}}>
            {hasActiveFilters?"Try different search or clear filters":"Upload some images first!"}
          </p>
        </div>
      )}
    </div>
  );
}
