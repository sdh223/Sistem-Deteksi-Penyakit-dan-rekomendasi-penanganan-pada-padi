// ========================================
// VARIABLES
// ========================================
let currentImageFile = null;
let currentFilename = null;

const uploadArea = document.getElementById("uploadArea");
const imageInput = document.getElementById("imageInput");
const previewContainer = document.getElementById("previewContainer");
const previewImage = document.getElementById("previewImage");
const predictBtn = document.getElementById("predictBtn");

// ========================================
// UPLOAD IMAGE HANDLERS
// ========================================
if (uploadArea) {
    uploadArea.addEventListener("dragover", (e) => {
        e.preventDefault();
        uploadArea.classList.add("dragover");
    });

    uploadArea.addEventListener("dragleave", () => {
        uploadArea.classList.remove("dragover");
    });

    uploadArea.addEventListener("drop", (e) => {
        e.preventDefault();
        uploadArea.classList.remove("dragover");
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith("image/")) {
            handleImageFile(file);
        } else {
            alert("File harus berupa gambar!");
        }
    });
}

if (imageInput) {
    imageInput.addEventListener("change", (e) => {
        if (e.target.files[0]) {
            handleImageFile(e.target.files[0]);
        }
    });
}

function handleImageFile(file) {
    if (file.size > 16 * 1024 * 1024) {
        alert("Ukuran file terlalu besar! Maksimal 16MB");
        return;
    }

    currentImageFile = file;
    const reader = new FileReader();
    reader.onload = function(e) {
        previewImage.src = e.target.result;
        uploadArea.style.display = "none";
        previewContainer.style.display = "block";
        
        // Cek apakah semua input terisi untuk enable button
        checkFormComplete();
    };
    reader.readAsDataURL(file);
}

function clearImage() {
    currentImageFile = null;
    uploadArea.style.display = "block";
    previewContainer.style.display = "none";
    predictBtn.disabled = true;
    document.getElementById("resultContainer").style.display = "none";
    imageInput.value = "";

    if (currentFilename) {
        fetch("/clear", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filename: currentFilename }),
        });
        currentFilename = null;
    }
}

// ========================================
// CHECK FORM COMPLETE
// ========================================
function checkFormComplete() {
    const hasImage = currentImageFile !== null;
    const temp = document.getElementById("soilTemp").value;
    const ph = document.getElementById("soilPh").value;
    const moisture = document.getElementById("soilMoisture").value;
    
    const hasTemp = temp !== "" && !isNaN(parseFloat(temp));
    const hasPh = ph !== "" && !isNaN(parseFloat(ph));
    const hasMoisture = moisture !== "" && !isNaN(parseFloat(moisture));
    
    const isComplete = hasImage && hasTemp && hasPh && hasMoisture;
    
    predictBtn.disabled = !isComplete;
    
    // Debug info
    console.log("Form complete:", isComplete, {
        hasImage, hasTemp, hasPh, hasMoisture,
        temp: temp,
        ph: ph,
        moisture: moisture
    });
}

// Add event listeners to soil inputs
document.getElementById("soilTemp").addEventListener("input", checkFormComplete);
document.getElementById("soilPh").addEventListener("input", checkFormComplete);
document.getElementById("soilMoisture").addEventListener("input", checkFormComplete);

// Also check on page load
document.addEventListener("DOMContentLoaded", function() {
    checkFormComplete();
});

// ========================================
// INTEGRATED PREDICTION
// ========================================
async function predictIntegrated() {
    if (!currentImageFile) {
        alert("Harap upload gambar daun padi!");
        return;
    }
    
    const temperature = document.getElementById("soilTemp").value;
    const ph = document.getElementById("soilPh").value;
    const soil_moisture = document.getElementById("soilMoisture").value;

    if (!temperature || !ph || !soil_moisture) {
        alert("Harap isi semua parameter tanah (Suhu, pH, Kelembaban Tanah)!");
        return;
    }

    const loading = document.getElementById("loading");
    const resultContainer = document.getElementById("resultContainer");

    loading.style.display = "block";
    predictBtn.disabled = true;
    resultContainer.style.display = "none";

    const formData = new FormData();
    formData.append("image", currentImageFile);

    try {
        // Step 1: Predict leaf disease
        const leafResponse = await fetch("/predict_leaf", {
            method: "POST",
            body: formData,
        });

        const leafResult = await leafResponse.json();
        
        if (!leafResponse.ok) {
            throw new Error(leafResult.error);
        }
        
        currentFilename = leafResult.filename;
        
        // Step 2: Predict soil condition (3 parameters)
        const soilResponse = await fetch("/predict_soil", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                temperature: parseFloat(temperature),
                ph: parseFloat(ph),
                soil_moisture: parseFloat(soil_moisture)
            }),
        });
        
        const soilResult = await soilResponse.json();
        
        if (!soilResponse.ok) {
            throw new Error(soilResult.error);
        }
        
        // Step 3: Get recommendation
        const recommendationResponse = await fetch("/get_recommendation", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                disease: leafResult.predicted_class,
                soil_condition: soilResult.predicted_condition
            }),
        });
        
        const recommendation = await recommendationResponse.json();
        
        // Step 4: Display result
        displayIntegratedResult(leafResult, soilResult, recommendation);
        
    } catch (error) {
        console.error("Error:", error);
        alert("Terjadi kesalahan: " + error.message);
    } finally {
        loading.style.display = "none";
        predictBtn.disabled = false;
        checkFormComplete();
    }
}

// ========================================
// DISPLAY INTEGRATED RESULT
// ========================================
function displayIntegratedResult(leafResult, soilResult, recommendation) {
    const resultContainer = document.getElementById("resultContainer");
    
    const leafConfidence = leafResult.confidence * 100;
    const soilConfidence = soilResult.confidence * 100;
    
    const diseaseDisplay = {
        'BLB': 'Bacterial Leaf Blight (Hawar Daun Bakteri)',
        'Bacterial_leaf_Blight': 'Bacterial Leaf Blight (Hawar Daun Bakteri)',
        'Brown_Spot': 'Brown Spot (Bercak Coklat)',
        'Healthy': 'Sehat (Tidak Terdeteksi Penyakit)',
        'Leaf_Blast': 'Leaf Blast (Ledakan Daun)'
    };
    
    const diseaseName = diseaseDisplay[leafResult.predicted_class] || leafResult.predicted_class;
    
    const soilIcons = {
        'Optimal': '✅',
        'Perlu Pemantauan': '⚠️',
        'Tanah Kering': '💧',
        'Tanah Asam': '🧪',
        'Terlalu Lembap': '🌊',
        'Suhu Tinggi': '🌡️'
    };
    
    const soilIcon = soilIcons[soilResult.predicted_condition] || '🌾';
    
    let confidenceColor = "#dc3545";
    if (leafConfidence >= 80) confidenceColor = "#28a745";
    else if (leafConfidence >= 60) confidenceColor = "#ffc107";
    
    let soilConfidenceColor = "#dc3545";
    if (soilConfidence >= 80) soilConfidenceColor = "#28a745";
    else if (soilConfidence >= 60) soilConfidenceColor = "#ffc107";
    
    const temperature = document.getElementById("soilTemp").value;
    const ph = document.getElementById("soilPh").value;
    const soilMoisture = document.getElementById("soilMoisture").value;
    
    const html = `
        <div class="result-card">
            <div class="result-header">
                <h3><i class="fas fa-stethoscope"></i> Hasil Diagnosis & Rekomendasi</h3>
            </div>
            
            <div class="row">
                <div class="col-md-6">
                    <div class="diagnosis-box">
                        <div class="diagnosis-label"><i class="fas fa-leaf"></i> Penyakit Daun</div>
                        <div class="diagnosis-value">${diseaseName}</div>
                        <div class="mt-2">
                            <div class="progress" style="height: 20px;">
                                <div class="progress-bar progress-bar-striped" 
                                     style="width: ${leafConfidence}%; background-color: ${confidenceColor};">
                                    ${leafResult.confidence_percentage}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="diagnosis-box">
                        <div class="diagnosis-label"><i class="fas fa-globe-asia"></i> Kondisi Tanah</div>
                        <div class="diagnosis-value">${soilIcon} ${soilResult.predicted_condition}</div>
                        <div class="mt-2">
                            <div class="progress" style="height: 20px;">
                                <div class="progress-bar progress-bar-striped" 
                                     style="width: ${soilConfidence}%; background-color: ${soilConfidenceColor};">
                                    ${soilResult.confidence_percentage}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            
            <div class="row mt-2">
                <div class="col-md-12">
                    <div class="alert alert-light">
                        <strong><i class="fas fa-chart-line"></i> Parameter Tanah yang Dimasukkan:</strong><br>
                        🌡️ Suhu: ${temperature}°C | 🧪 pH: ${ph} | 💧 Kelembaban Tanah: ${soilMoisture}%
                    </div>
                </div>
            </div>
            
            <div class="recommendation-box">
                <div class="recommendation-title">
                    <i class="fas fa-lightbulb"></i> Rekomendasi Penanganan Terpadu
                </div>
                
                <div class="recommendation-pupuk">
                    <strong><i class="fas fa-seedling"></i> Rekomendasi Pupuk:</strong><br>
                    ${recommendation.recommendation_pupuk}
                </div>
                
                <div class="recommendation-tambahan">
                    <strong><i class="fas fa-tools"></i> Rekomendasi Tambahan:</strong><br>
                    ${recommendation.recommendation_tambahan}
                </div>
            </div>
            
            <div class="row mt-3">
                <div class="col-md-6">
                    <div class="alert alert-secondary">
                        <strong><i class="fas fa-chart-line"></i> Detail Penyakit:</strong><br>
                        ${getDiseaseDescription(leafResult.predicted_class)}
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="alert alert-secondary">
                        <strong><i class="fas fa-tachometer-alt"></i> Detail Kondisi Tanah:</strong><br>
                        ${getSoilDescription(soilResult.predicted_condition)}
                    </div>
                </div>
            </div>
            
            <div class="text-center mt-4">
                <button class="btn btn-success" onclick="resetForm()">
                    <i class="fas fa-plus-circle"></i> Analisis Baru
                </button>
            </div>
        </div>
    `;
    
    resultContainer.innerHTML = html;
    resultContainer.style.display = "block";
    resultContainer.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function getDiseaseDescription(disease) {
    const descriptions = {
        'BLB': "Disebabkan oleh bakteri Xanthomonas oryzae. Gejala: daun menguning seperti terbakar, tepi daun bergelombang.",
        'Bacterial_leaf_Blight': "Disebabkan oleh bakteri Xanthomonas oryzae. Gejala: daun menguning seperti terbakar, tepi daun bergelombang.",
        'Brown_Spot': "Disebabkan oleh jamur Bipolaris oryzae. Gejala: bercak coklat berbentuk oval pada daun.",
        'Healthy': "Tanaman dalam kondisi sehat. Lakukan perawatan preventif untuk menjaga kesehatan tanaman.",
        'Leaf_Blast': "Disebabkan oleh jamur Pyricularia oryzae. Gejala: bercak berbentuk belah ketupat keabu-abuan."
    };
    return descriptions[disease] || "Konsultasikan dengan ahli pertanian setempat.";
}

function getSoilDescription(condition) {
    const descriptions = {
        'Optimal': "Kondisi tanah ideal untuk pertumbuhan padi. Semua parameter dalam batas normal.",
        'Perlu Pemantauan': "Beberapa parameter mendekati batas kritis. Perlu monitoring intensif.",
        'Tanah Kering': "Kekurangan air dapat menghambat pertumbuhan dan menyebabkan kerusakan tanaman.",
        'Tanah Asam': "pH terlalu rendah menghambat penyerapan nutrisi penting bagi tanaman padi.",
        'Terlalu Lembap': "Genangan berlebih dapat memicu pertumbuhan jamur dan penyakit akar.",
        'Suhu Tinggi': "Suhu tanah terlalu tinggi dapat menyebabkan stres pada tanaman padi."
    };
    return descriptions[condition] || "Perlu konsultasi lebih lanjut dengan ahli pertanian.";
}

function resetForm() {
    clearImage();
    document.getElementById("soilTemp").value = "";
    document.getElementById("soilPh").value = "";
    document.getElementById("soilMoisture").value = "";
    document.getElementById("resultContainer").style.display = "none";
    checkFormComplete();
}

async function checkHealth() {
    try {
        const response = await fetch("/health");
        const data = await response.json();
        console.log("Server health:", data);
    } catch (error) {
        console.error("Health check failed:", error);
    }
}

// Initial check
checkHealth();