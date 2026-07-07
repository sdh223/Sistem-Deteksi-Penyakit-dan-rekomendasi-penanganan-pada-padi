// ========================================
// KONFIGURASI API
// ========================================
const API = {
    baseURL: window.location.origin,
    endpoints: {
        leafPredict: '/api/predict/leaf',
        soilPredict: '/api/predict/soil',
        recommendation: '/api/recommendation',
        health: '/api/health',
        clear: '/api/clear',
        models: '/api/models/info'
    }
};

// ========================================
// VARIABLES
// ========================================
let currentImageFile = null;
let currentFilename = null;
let isProcessing = false;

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
            showAlert("File harus berupa gambar!", "warning");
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
        showAlert("Ukuran file terlalu besar! Maksimal 16MB", "danger");
        return;
    }

    currentImageFile = file;
    const reader = new FileReader();
    reader.onload = function(e) {
        previewImage.src = e.target.result;
        uploadArea.style.display = "none";
        previewContainer.style.display = "block";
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
    document.getElementById("resultContainer").innerHTML = "";
    imageInput.value = "";

    if (currentFilename) {
        fetch(`${API.baseURL}${API.endpoints.clear}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filename: currentFilename }),
        }).catch(err => console.error("Clear error:", err));
        currentFilename = null;
    }
}

// ========================================
// SHOW ALERT
// ========================================
function showAlert(message, type = "danger") {
    const alertDiv = document.createElement("div");
    alertDiv.className = `alert alert-${type} alert-dismissible fade show position-fixed top-0 start-50 translate-middle-x mt-3`;
    alertDiv.style.zIndex = "9999";
    alertDiv.style.minWidth = "300px";
    alertDiv.style.maxWidth = "90%";
    alertDiv.innerHTML = `
        ${message}
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    `;
    document.body.prepend(alertDiv);
    setTimeout(() => {
        if (alertDiv.parentNode) alertDiv.remove();
    }, 5000);
}

// ========================================
// CHECK FORM COMPLETE
// ========================================
function checkFormComplete() {
    const hasImage = currentImageFile !== null;
    const hasTemp = document.getElementById("soilTemp").value.trim() !== "";
    const hasPh = document.getElementById("soilPh").value.trim() !== "";
    const hasMoisture = document.getElementById("soilMoisture").value.trim() !== "";
    
    predictBtn.disabled = !(hasImage && hasTemp && hasPh && hasMoisture) || isProcessing;
}

// Add event listeners
document.getElementById("soilTemp").addEventListener("input", checkFormComplete);
document.getElementById("soilPh").addEventListener("input", checkFormComplete);
document.getElementById("soilMoisture").addEventListener("input", checkFormComplete);

// ========================================
// INTEGRATED PREDICTION
// ========================================
async function predictIntegrated() {
    if (isProcessing) return;
    
    if (!currentImageFile) {
        showAlert("Harap upload gambar daun padi!", "warning");
        return;
    }
    
    const temperature = document.getElementById("soilTemp").value.trim();
    const ph = document.getElementById("soilPh").value.trim();
    const soil_moisture = document.getElementById("soilMoisture").value.trim();

    if (!temperature || !ph || !soil_moisture) {
        showAlert("Harap isi semua parameter tanah (Suhu, pH, Kelembaban Tanah)!", "warning");
        return;
    }

    const loading = document.getElementById("loading");
    const resultContainer = document.getElementById("resultContainer");

    loading.style.display = "block";
    isProcessing = true;
    predictBtn.disabled = true;
    resultContainer.style.display = "none";

    const formData = new FormData();
    formData.append("image", currentImageFile);

    try {
        // Step 1: Predict leaf disease
        const leafResponse = await fetch(`${API.baseURL}${API.endpoints.leafPredict}`, {
            method: "POST",
            body: formData,
        });

        if (!leafResponse.ok) {
            const errorData = await leafResponse.json();
            throw new Error(errorData.error || `HTTP ${leafResponse.status}`);
        }

        const leafResult = await leafResponse.json();
        currentFilename = leafResult.filename;

        // Step 2: Predict soil condition (RULE BASED - hanya 3 parameter)
        const soilResponse = await fetch(`${API.baseURL}${API.endpoints.soilPredict}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                temperature: parseFloat(temperature),
                ph: parseFloat(ph),
                soil_moisture: parseFloat(soil_moisture)
            }),
        });

        if (!soilResponse.ok) {
            const errorData = await soilResponse.json();
            throw new Error(errorData.error || `HTTP ${soilResponse.status}`);
        }

        const soilResult = await soilResponse.json();

        // Step 3: Get recommendation
        const recommendationResponse = await fetch(`${API.baseURL}${API.endpoints.recommendation}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                disease: leafResult.predicted_class,
                soil_condition: soilResult.predicted_condition
            }),
        });

        if (!recommendationResponse.ok) {
            const errorData = await recommendationResponse.json();
            throw new Error(errorData.error || `HTTP ${recommendationResponse.status}`);
        }

        const recommendation = await recommendationResponse.json();

        // Step 4: Display result
        displayIntegratedResult(leafResult, soilResult, recommendation);

    } catch (error) {
        console.error("Prediction error:", error);
        showAlert("Terjadi kesalahan: " + error.message, "danger");
    } finally {
        loading.style.display = "none";
        isProcessing = false;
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
    
    // Mapping penyakit
    const diseaseDisplay = {
        'BLB': 'Bacterial Leaf Blight (Hawar Daun Bakteri)',
        'Brown_Spot': 'Brown Spot (Bercak Coklat)',
        'Healthy': 'Sehat (Tidak Terdeteksi Penyakit)',
        'Leaf_Blast': 'Leaf Blast (Ledakan Daun)'
    };
    
    const diseaseName = diseaseDisplay[leafResult.predicted_class] || leafResult.predicted_class;
    
    // Soil icons
    const soilIcons = {
        'Optimal': '✅',
        'Perlu Pemantauan': '⚠️',
        'Tanah Asam': '🧪',
        'Tanah Kering': '💧',
        'Tanah Lembap': '🌊',
        'Suhu Tanah Tinggi': '🌡️',
        'Suhu Tanah Rendah': '❄️',
        'Tanah Alkalis': '🧪',
        'Tanah Asam & Kering': '🧪💧',
        'Tanah Asam & Lembap': '🧪🌊',
        'Tanah Alkalis & Kering': '🧪💧',
        'Tanah Kering & Suhu Tinggi': '🌡️💧',
        'Tanah Lembap & Suhu Tinggi': '🌡️🌊',
        'Tanah Lembap & Dingin': '❄️🌊',
        'Kritis - Perlu Penanganan Segera': '🚨'
    };
    
    const soilIcon = soilIcons[soilResult.predicted_condition] || '🌾';
    
    // Severity color
    const severityColors = {
        'success': '#28a745',
        'warning': '#ffc107',
        'danger': '#dc3545',
        'info': '#17a2b8'
    };
    
    const severityColor = severityColors[soilResult.severity] || '#6c757d';
    
    // Confidence color
    let confidenceColor = "#dc3545";
    if (leafConfidence >= 80) confidenceColor = "#28a745";
    else if (leafConfidence >= 60) confidenceColor = "#ffc107";
    
    const temperature = document.getElementById("soilTemp").value;
    const ph = document.getElementById("soilPh").value;
    const soilMoisture = document.getElementById("soilMoisture").value;
    
    // Get soil details
    const details = soilResult.details || {};
    const phDetail = details.ph || {};
    const tempDetail = details.temperature || {};
    const moistureDetail = details.moisture || {};
    
    // Build recommendation text
    let recommendationText = recommendation.recommendation || '';
    if (recommendation.pupuk && recommendation.pupuk !== recommendation.recommendation) {
        recommendationText = recommendation.pupuk;
    }
    
    // Soil recommendations
    const soilRecs = soilResult.recommendations || [];
    
    const html = `
        <div class="result-card">
            <div class="result-header">
                <h3><i class="fas fa-stethoscope"></i> Hasil Diagnosis & Rekomendasi</h3>
            </div>
            
            <!-- Row 1: Penyakit & Kondisi Tanah -->
            <div class="row">
                <div class="col-md-6">
                    <div class="diagnosis-box">
                        <div class="diagnosis-label"><i class="fas fa-leaf"></i> Penyakit Daun</div>
                        <div class="diagnosis-value">${diseaseName}</div>
                        <div class="mt-2">
                            <div class="progress" style="height: 20px;">
                                <div class="progress-bar progress-bar-striped progress-bar-animated" 
                                     style="width: ${leafConfidence}%; background-color: ${confidenceColor};">
                                    ${leafResult.confidence_percentage}
                                </div>
                            </div>
                            <small class="text-muted">Tingkat Keyakinan</small>
                        </div>
                        ${leafResult.top_3 ? `
                        <div class="mt-2">
                            <small class="text-muted">Top 3 Prediksi:</small>
                            <ul class="list-unstyled small">
                                ${leafResult.top_3.map(item => 
                                    `<li>${item.class}: ${item.percentage}</li>`
                                ).join('')}
                            </ul>
                        </div>
                        ` : ''}
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="diagnosis-box" style="border-left: 4px solid ${severityColor};">
                        <div class="diagnosis-label"><i class="fas fa-globe-asia"></i> Kondisi Tanah</div>
                        <div class="diagnosis-value">${soilIcon} ${soilResult.predicted_condition}</div>
                        <div class="mt-2">
                            <div class="progress" style="height: 20px;">
                                <div class="progress-bar progress-bar-striped progress-bar-animated" 
                                     style="width: ${soilConfidence}%; background-color: ${severityColor};">
                                    ${soilResult.confidence_percentage}
                                </div>
                            </div>
                            <small class="text-muted">Tingkat Keyakinan</small>
                        </div>
                        <div class="mt-2">
                            <small class="text-muted">Status: <span class="badge bg-${soilResult.severity}">${soilResult.severity.toUpperCase()}</span></small>
                            ${soilResult.problem_count > 0 ? `
                            <br><small class="text-muted">Jumlah Masalah: ${soilResult.problem_count}</small>
                            ` : ''}
                        </div>
                    </div>
                </div>
            </div>
            
            <!-- Row 2: Parameter Tanah -->
            <div class="row mt-3">
                <div class="col-md-12">
                    <div class="alert alert-light border">
                        <h6><i class="fas fa-chart-line"></i> Detail Parameter Tanah</h6>
                        <div class="row">
                            <div class="col-md-4">
                                <strong>🌡️ Suhu Tanah:</strong> ${temperature}°C
                                <br><span class="badge bg-${tempDetail.level || 'secondary'}">${tempDetail.status || '-'}</span>
                                <br><small class="text-muted">${tempDetail.description || ''}</small>
                            </div>
                            <div class="col-md-4">
                                <strong>🧪 pH Tanah:</strong> ${ph}
                                <br><span class="badge bg-${phDetail.level || 'secondary'}">${phDetail.status || '-'}</span>
                                <br><small class="text-muted">${phDetail.description || ''}</small>
                            </div>
                            <div class="col-md-4">
                                <strong>💧 Kelembaban Tanah:</strong> ${soilMoisture}%
                                <br><span class="badge bg-${moistureDetail.level || 'secondary'}">${moistureDetail.status || '-'}</span>
                                <br><small class="text-muted">${moistureDetail.description || ''}</small>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            
            <!-- Row 3: Rekomendasi Perbaikan Tanah -->
            ${soilRecs.length > 0 ? `
            <div class="row mt-3">
                <div class="col-md-12">
                    <div class="alert alert-success">
                        <h6><i class="fas fa-list-check"></i> Rekomendasi Perbaikan Tanah</h6>
                        <ul class="mb-0">
                            ${soilRecs.map(rec => `<li>${rec}</li>`).join('')}
                        </ul>
                    </div>
                </div>
            </div>
            ` : ''}
            
            <!-- Row 4: Rekomendasi Terpadu -->
            <div class="row mt-3">
                <div class="col-md-12">
                    <div class="recommendation-box">
                        <div class="recommendation-title">
                            <i class="fas fa-lightbulb"></i> Rekomendasi Penanganan Terpadu
                        </div>
                        <div class="recommendation-content">
                            <p><strong><i class="fas fa-seedling"></i> Rekomendasi Pupuk:</strong></p>
                            <p>${recommendationText || 'Konsultasikan dengan penyuluh pertanian setempat.'}</p>
                            ${recommendation.tambahan ? `
                            <p class="mt-2"><strong><i class="fas fa-info-circle"></i> Tambahan:</strong></p>
                            <p>${recommendation.tambahan}</p>
                            ` : ''}
                        </div>
                    </div>
                </div>
            </div>
            
            <!-- Row 5: Deskripsi -->
            <div class="row mt-3">
                <div class="col-md-6">
                    <div class="alert alert-secondary">
                        <strong><i class="fas fa-info-circle"></i> Tentang Penyakit:</strong><br>
                        ${getDiseaseDescription(leafResult.predicted_class)}
                    </div>
                </div>
                <div class="col-md-6">
                    <div class="alert alert-secondary">
                        <strong><i class="fas fa-info-circle"></i> Tentang Kondisi Tanah:</strong><br>
                        ${soilResult.condition_description || getSoilDescription(soilResult.predicted_condition)}
                    </div>
                </div>
            </div>
            
            <!-- Button -->
            <div class="text-center mt-4">
                <button class="btn btn-success" onclick="resetForm()">
                    <i class="fas fa-plus-circle"></i> Analisis Baru
                </button>
            </div>
        </div>
    `;
    
    resultContainer.innerHTML = html;
    resultContainer.style.display = "block";
    resultContainer.scrollIntoView({ behavior: "smooth", block: "center" });
}

// ========================================
// DESKRIPSI PENYAKIT
// ========================================
function getDiseaseDescription(disease) {
    const descriptions = {
        'BLB': "Disebabkan oleh bakteri Xanthomonas oryzae. Gejala: daun menguning seperti terbakar, tepi daun bergelombang. Penyebaran melalui air dan angin.",
        'Brown_Spot': "Disebabkan oleh jamur Bipolaris oryzae. Gejala: bercak coklat berbentuk oval pada daun. Biasanya muncul pada fase vegetatif.",
        'Healthy': "Tanaman dalam kondisi sehat. Lakukan perawatan preventif untuk menjaga kesehatan tanaman tetap optimal.",
        'Leaf_Blast': "Disebabkan oleh jamur Pyricularia oryzae. Gejala: bercak berbentuk belah ketupat keabu-abuan dengan tepi coklat."
    };
    return descriptions[disease] || "Konsultasikan dengan ahli pertanian setempat untuk diagnosis lebih lanjut.";
}

// ========================================
// DESKRIPSI KONDISI TANAH
// ========================================
function getSoilDescription(condition) {
    const descriptions = {
        'Optimal': "Kondisi tanah ideal untuk pertumbuhan padi. Semua parameter dalam batas normal.",
        'Perlu Pemantauan': "Beberapa parameter mendekati batas kritis. Perlu monitoring intensif setiap 3-5 hari.",
        'Tanah Asam': "pH terlalu rendah menghambat penyerapan nutrisi penting bagi tanaman padi.",
        'Tanah Kering': "Kekurangan air dapat menghambat pertumbuhan dan menyebabkan kerusakan tanaman.",
        'Tanah Lembap': "Genangan berlebih dapat memicu pertumbuhan jamur dan penyakit akar.",
        'Suhu Tanah Tinggi': "Suhu tanah terlalu tinggi dapat menyebabkan stres pada tanaman padi.",
        'Suhu Tanah Rendah': "Suhu tanah terlalu rendah menghambat pertumbuhan dan metabolisme tanaman.",
        'Tanah Alkalis': "pH terlalu tinggi menghambat penyerapan unsur hara mikro.",
        'Tanah Asam & Kering': "Kombinasi pH rendah dan kekeringan - sangat tidak ideal.",
        'Tanah Asam & Lembap': "Kombinasi pH rendah dan kelembaban tinggi - risiko penyakit meningkat.",
        'Tanah Alkalis & Kering': "Kombinasi pH tinggi dan kekeringan - perlu perbaikan segera.",
        'Tanah Kering & Suhu Tinggi': "Kombinasi kekeringan dan panas - tanaman sangat stres.",
        'Tanah Lembap & Suhu Tinggi': "Kombinasi lembap dan panas - risiko penyakit jamur tinggi.",
        'Tanah Lembap & Dingin': "Kombinasi lembap dan dingin - risiko busuk akar.",
        'Kritis - Perlu Penanganan Segera': "Kondisi tanah sangat buruk, perlu tindakan segera."
    };
    return descriptions[condition] || "Perlu konsultasi lebih lanjut dengan ahli pertanian.";
}

// ========================================
// RESET FORM
// ========================================
function resetForm() {
    clearImage();
    document.getElementById("soilTemp").value = "";
    document.getElementById("soilPh").value = "";
    document.getElementById("soilMoisture").value = "";
    document.getElementById("resultContainer").style.display = "none";
    document.getElementById("resultContainer").innerHTML = "";
    checkFormComplete();
}

// ========================================
// HEALTH CHECK
// ========================================
async function checkHealth() {
    try {
        const response = await fetch(`${API.baseURL}${API.endpoints.health}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        console.log("✅ Server health:", data);
        
        if (data.models) {
            console.log(`🌿 Leaf model: ${data.models.leaf_model ? '✅' : '❌'}`);
            console.log(`🌱 Soil model: ${data.models.soil_model ? '✅' : '❌'}`);
            console.log(`📋 Recommendations: ${data.recommendations}`);
        }
        
        if (data.leaf_classes) {
            console.log(`🌿 Leaf classes: ${data.leaf_classes.join(', ')}`);
        }
    } catch (error) {
        console.error("❌ Health check failed:", error);
        showAlert("Gagal terhubung ke server. Pastikan server berjalan.", "danger");
    }
}

// ========================================
// KEYBOARD SHORTCUTS
// ========================================
document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !predictBtn.disabled && document.activeElement?.tagName !== 'TEXTAREA') {
        predictIntegrated();
    }
    if (e.key === 'Escape') {
        resetForm();
    }
});

// ========================================
// INIT
// ========================================
console.log("🌾 Padi Smart Farming System v3.0");
console.log("📌 Rule-Based Soil Classification");
checkHealth();

// Export untuk global access
window.predictIntegrated = predictIntegrated;
window.resetForm = resetForm;
window.clearImage = clearImage;
window.checkFormComplete = checkFormComplete;