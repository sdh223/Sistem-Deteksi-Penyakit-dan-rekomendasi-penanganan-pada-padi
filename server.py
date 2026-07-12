# -*- coding: utf-8 -*-
"""
Flask Web App - Deteksi Penyakit Daun Padi & Rekomendasi Tanah Terintegrasi
"""

import os
import json
import uuid
import joblib
import numpy as np
import tensorflow as tf
from flask import Flask, request, jsonify, send_from_directory
from werkzeug.utils import secure_filename
from PIL import Image
import io

app = Flask(__name__, static_folder='.')

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_FOLDER = os.path.join(BASE_DIR, 'static', 'uploads')
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'JPG', 'JPEG'}

os.makedirs(UPLOAD_FOLDER, exist_ok=True)

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024
IMG_SIZE = 224

print("="*50)
print("LOADING MODELS")
print("="*50)

# LOAD LEAF MODEL
with open(os.path.join(BASE_DIR, 'model', 'class_names.json'), 'r') as f:
    class_info = json.load(f)
    LEAF_CLASSES = class_info['class_names']
print(f"Daun classes: {LEAF_CLASSES}")

leaf_model_path = os.path.join(BASE_DIR, 'model', 'padi_disease_model_v2.keras')
try:
    leaf_model = tf.keras.models.load_model(leaf_model_path)
    print("Model daun loaded successfully!")
except:
    leaf_model = tf.keras.models.load_model(leaf_model_path, compile=False)
    leaf_model.compile(optimizer='adam', loss='categorical_crossentropy', metrics=['accuracy'])
    print("Model daun loaded with compile=False")

# LOAD SOIL MODEL
soil_model_path = os.path.join(BASE_DIR, 'model', 'soil_recommendation_mlp.keras')
soil_model = tf.keras.models.load_model(soil_model_path)
print("Model tanah loaded successfully!")

# PAKAI SCALER LAMA (4 FITUR)
soil_scaler_path = os.path.join(BASE_DIR, 'model', 'soil_scaler.pkl')
soil_scaler = joblib.load(soil_scaler_path)
print(f"✅ Loaded scaler with {soil_scaler.n_features_in_} features")

soil_label_encoder = joblib.load(os.path.join(BASE_DIR, 'model', 'soil_label_encoder.pkl'))

with open(os.path.join(BASE_DIR, 'model', 'soil_model_info.json'), 'r') as f:
    soil_info = json.load(f)
    SOIL_CLASSES = soil_info['class_names']
print(f"Tanah classes: {SOIL_CLASSES}")

# ========================================
# 24 REKOMENDASI LENGKAP
# ========================================
RECOMMENDATIONS = {
    # ===== OPTIMAL =====
    ('Healthy', 'Optimal'): {
        'pupuk': 'Pemupukan pemeliharaan Urea 100 kg/ha + SP-36 50 kg/ha + KCl 50 kg/ha',
        'tambahan': 'Lakukan monitoring rutin setiap 7 hari'
    },
    ('Leaf_Blast', 'Optimal'): {
        'pupuk': 'Fungisida (triazol 1-2 mL/L) + Urea dikurangi 50% (50 kg/ha)',
        'tambahan': 'Semprot fungisida sesuai dosis yang dianjurkan'
    },
    ('BLB', 'Optimal'): {
        'pupuk': 'Bakterisida (streptomisin 0,2 g/L) + Urea dikurangi 50% + KCl ditingkatkan 100 kg/ha',
        'tambahan': 'Semprot bakterisida secara rutin'
    },
    ('Brown_Spot', 'Optimal'): {
        'pupuk': 'Fungisida (mankozeb 2 g/L) + Pupuk Kalium (KCl) 100 kg/ha + NPK seimbang',
        'tambahan': 'Semprot fungisida mankozeb 2 g/L'
    },
    
    # ===== TANAH KERING =====
    ('Healthy', 'Tanah Kering'): {
        'pupuk': 'Irigasi bertahap + NPK standar (100-50-50 kg/ha)',
        'tambahan': 'Lakukan irigasi secara bertahap untuk menghindari stres air'
    },
    ('Leaf_Blast', 'Tanah Kering'): {
        'pupuk': 'Fungisida (triazol) + Irigasi teratur + Urea 50 kg/ha',
        'tambahan': 'Semprot fungisida triazol dan jaga kelembaban tanah'
    },
    ('BLB', 'Tanah Kering'): {
        'pupuk': 'Bakterisida (streptomisin) + Irigasi bertahap + KCl 75 kg/ha',
        'tambahan': 'Semprot bakterisida streptomisin secara rutin'
    },
    ('Brown_Spot', 'Tanah Kering'): {
        'pupuk': 'Fungisida (mankozeb) + KCl 100 kg/ha + Irigasi bertahap',
        'tambahan': 'Semprot fungisida mankozeb dan lakukan irigasi bertahap'
    },
    
    # ===== TERLALU LEMBAP =====
    ('Healthy', 'Terlalu Lembap'): {
        'pupuk': 'Perbaiki drainase + Kurangi irigasi + NPK standar',
        'tambahan': 'Buat saluran drainase untuk mengurangi genangan air'
    },
    ('Leaf_Blast', 'Terlalu Lembap'): {
        'pupuk': 'Fungisida (triazol) + Kurangi irigasi + Urea 50 kg/ha',
        'tambahan': 'Semprot fungisida triazol dan kurangi frekuensi irigasi'
    },
    ('BLB', 'Terlalu Lembap'): {
        'pupuk': 'Bakterisida (streptomisin) + Kurangi irigasi + KCl 75 kg/ha',
        'tambahan': 'Semprot bakterisida streptomisin dan perbaiki drainase'
    },
    ('Brown_Spot', 'Terlalu Lembap'): {
        'pupuk': 'Fungisida (mankozeb) + KCl 75 kg/ha + Perbaiki drainase',
        'tambahan': 'Semprot fungisida mankozeb dan perbaiki sistem drainase'
    },
    
    # ===== TANAH ASAM =====
    ('Healthy', 'Tanah Asam'): {
        'pupuk': 'Dolomit 2 ton/ha + NPK standar (100-50-50 kg/ha)',
        'tambahan': 'Aplikasikan dolomit 2 ton/ha untuk menaikkan pH tanah'
    },
    ('Leaf_Blast', 'Tanah Asam'): {
        'pupuk': 'Fungisida (triazol) + Dolomit 2 ton/ha + Urea 50 kg/ha',
        'tambahan': 'Semprot fungisida triazol dan aplikasikan dolomit'
    },
    ('BLB', 'Tanah Asam'): {
        'pupuk': 'Bakterisida (streptomisin) + Dolomit 2 ton/ha + KCl 75 kg/ha',
        'tambahan': 'Semprot bakterisida streptomisin dan aplikasikan dolomit'
    },
    ('Brown_Spot', 'Tanah Asam'): {
        'pupuk': 'Fungisida (mankozeb) + KCl 100 kg/ha + Dolomit 2 ton/ha',
        'tambahan': 'Semprot fungisida mankozeb dan aplikasikan dolomit'
    },
    
    # ===== SUHU TINGGI =====
    ('Healthy', 'Suhu Tinggi'): {
        'pupuk': 'Irigasi pagi/sore + NPK standar + Mulsa organik',
        'tambahan': 'Lakukan irigasi pada pagi dan sore hari, gunakan mulsa organik'
    },
    ('Leaf_Blast', 'Suhu Tinggi'): {
        'pupuk': 'Fungisida (triazol) + Irigasi pagi/sore + Urea 50 kg/ha',
        'tambahan': 'Semprot fungisida triazol dan irigasi pagi/sore'
    },
    ('BLB', 'Suhu Tinggi'): {
        'pupuk': 'Bakterisida (streptomisin) + Irigasi pagi/sore + KCl 75 kg/ha',
        'tambahan': 'Semprot bakterisida streptomisin dan irigasi pagi/sore'
    },
    ('Brown_Spot', 'Suhu Tinggi'): {
        'pupuk': 'Fungisida (mankozeb) + KCl 100 kg/ha + Irigasi pagi/sore',
        'tambahan': 'Semprot fungisida mankozeb dan irigasi pagi/sore'
    },
    
    # ===== PERLU PEMANTAUAN =====
    ('Healthy', 'Perlu Pemantauan'): {
        'pupuk': 'Monitoring intensif + NPK standar',
        'tambahan': 'Cek parameter tanah dalam 3 hari, lakukan monitoring intensif'
    },
    ('Leaf_Blast', 'Perlu Pemantauan'): {
        'pupuk': 'Fungisida (triazol) + Monitoring intensif + Kurangi Urea 30%',
        'tambahan': 'Semprot fungisida triazol dan kurangi Urea 30%'
    },
    ('BLB', 'Perlu Pemantauan'): {
        'pupuk': 'Bakterisida (streptomisin) + Monitoring intensif + Kurangi Urea 25%',
        'tambahan': 'Semprot bakterisida streptomisin dan kurangi Urea 25%'
    },
    ('Brown_Spot', 'Perlu Pemantauan'): {
        'pupuk': 'Fungisida (mankozeb) + KCl 75 kg/ha + Monitoring intensif',
        'tambahan': 'Semprot fungisida mankozeb dan lakukan monitoring intensif'
    },
}

print(f"\n✅ Loaded {len(RECOMMENDATIONS)} recommendations")
print("\nRekomendasi yang tersedia:")
for key in RECOMMENDATIONS.keys():
    print(f"  - {key[0]} + {key[1]}")

# ========================================
# FUNGSI
# ========================================
def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def preprocess_leaf_image(image_bytes):
    image = Image.open(io.BytesIO(image_bytes))
    if image.mode != 'RGB':
        image = image.convert('RGB')
    image = image.resize((IMG_SIZE, IMG_SIZE))
    img_array = np.array(image, dtype=np.float32)
    img_array = tf.keras.applications.efficientnet.preprocess_input(img_array)
    img_array = np.expand_dims(img_array, axis=0)
    return img_array

def predict_leaf_disease(image_bytes):
    img_array = preprocess_leaf_image(image_bytes)
    predictions = leaf_model.predict(img_array, verbose=0)[0]
    predicted_idx = np.argmax(predictions)
    predicted_class = LEAF_CLASSES[predicted_idx]
    confidence = float(predictions[predicted_idx])
    return {
        'predicted_class': predicted_class,
        'confidence': confidence,
        'confidence_percentage': f"{confidence*100:.2f}%"
    }

def predict_soil_condition(temperature, ph, soil_moisture):
    """
    Model mengharapkan 4 fitur:
    1. Suhu Tanah
    2. Kelembaban Udara (pakai default 65%)
    3. pH Tanah
    4. Kelembaban Tanah
    """
    DEFAULT_HUMIDITY = 65.0
    
    input_data = np.array([[temperature, DEFAULT_HUMIDITY, ph, soil_moisture]])
    input_scaled = soil_scaler.transform(input_data)
    predictions = soil_model.predict(input_scaled, verbose=0)[0]
    predicted_idx = np.argmax(predictions)
    predicted_class = soil_label_encoder.inverse_transform([predicted_idx])[0]
    confidence = np.max(predictions)
    return {
        'predicted_condition': predicted_class,
        'confidence': float(confidence),
        'confidence_percentage': f"{confidence*100:.2f}%"
    }

def get_integrated_recommendation(disease, soil_condition):
    # Mapping untuk penyakit
    DISEASE_MAPPING = {
        'Bacterial_leaf_Blight': 'BLB',
        'bacterial_leaf_blight': 'BLB',
        'BLB': 'BLB',
        'Brown_Spot': 'Brown_Spot',
        'brown_spot': 'Brown_Spot',
        'Leaf_Blast': 'Leaf_Blast',
        'leaf_blast': 'Leaf_Blast',
        'Healthy': 'Healthy',
        'healthy': 'Healthy'
    }
    
    mapped_disease = DISEASE_MAPPING.get(disease, disease)
    key = (mapped_disease, soil_condition)
    
    print(f"\n🔍 Mencari rekomendasi: {mapped_disease} + {soil_condition}")
    
    if key in RECOMMENDATIONS:
        rec = RECOMMENDATIONS[key]
        print(f"✅ Found: {key}")
        return {
            'recommendation': f"{rec['pupuk']}. {rec['tambahan']}",
            'recommendation_pupuk': rec['pupuk'],
            'recommendation_tambahan': rec['tambahan']
        }
    
    # Coba cari berdasarkan penyakit saja
    for (d, s), rec in RECOMMENDATIONS.items():
        if d == mapped_disease:
            print(f"⚠️ Found by disease only: {d} (soil: {s})")
            return {
                'recommendation': f"{rec['pupuk']}. {rec['tambahan']}",
                'recommendation_pupuk': rec['pupuk'],
                'recommendation_tambahan': rec['tambahan']
            }
    
    print(f"❌ No recommendation found for {mapped_disease} + {soil_condition}")
    return {
        'recommendation': 'Konsultasikan dengan penyuluh pertanian setempat untuk penanganan lebih lanjut.',
        'recommendation_pupuk': 'Konsultasikan dengan penyuluh pertanian setempat.',
        'recommendation_tambahan': 'Konsultasikan dengan penyuluh pertanian setempat.'
    }

# ========================================
# ROUTES
# ========================================
@app.route('/')
def serve_index():
    return send_from_directory('.', 'index.html')

@app.route('/style.css')
def serve_css():
    return send_from_directory('.', 'style.css')

@app.route('/script.js')
def serve_js():
    return send_from_directory('.', 'script.js')

@app.route('/predict_leaf', methods=['POST'])
def predict_leaf():
    try:
        if 'image' not in request.files:
            return jsonify({'error': 'No image uploaded'}), 400
        file = request.files['image']
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        if not allowed_file(file.filename):
            return jsonify({'error': 'File type not allowed'}), 400
        
        image_bytes = file.read()
        result = predict_leaf_disease(image_bytes)
        
        filename = f"{uuid.uuid4().hex}_{secure_filename(file.filename)}"
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        Image.open(io.BytesIO(image_bytes)).save(filepath)
        result['image_path'] = f'/static/uploads/{filename}'
        result['filename'] = filename
        
        print(f"🌿 Leaf: {result['predicted_class']} ({result['confidence_percentage']})")
        return jsonify(result)
    except Exception as e:
        print(f"Error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/predict_soil', methods=['POST'])
def predict_soil():
    try:
        data = request.get_json()
        temperature = float(data.get('temperature', 0))
        ph = float(data.get('ph', 0))
        soil_moisture = float(data.get('soil_moisture', 0))
        
        print(f"🌱 Soil input - Temp: {temperature}, pH: {ph}, Moisture: {soil_moisture}")
        result = predict_soil_condition(temperature, ph, soil_moisture)
        print(f"🌱 Soil result: {result['predicted_condition']} ({result['confidence_percentage']})")
        return jsonify(result)
    except Exception as e:
        print(f"Error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/get_recommendation', methods=['POST'])
def get_recommendation():
    try:
        data = request.get_json()
        disease = data.get('disease', '')
        soil_condition = data.get('soil_condition', '')
        result = get_integrated_recommendation(disease, soil_condition)
        return jsonify(result)
    except Exception as e:
        print(f"Error: {str(e)}")
        return jsonify({'error': str(e)}), 500

@app.route('/clear', methods=['POST'])
def clear():
    try:
        data = request.get_json()
        filename = data.get('filename', '')
        if filename:
            filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
            if os.path.exists(filepath):
                os.remove(filepath)
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'healthy',
        'leaf_model_loaded': leaf_model is not None,
        'soil_model_loaded': soil_model is not None,
        'soil_features': soil_scaler.n_features_in_,
        'recommendation_count': len(RECOMMENDATIONS)
    })

if __name__ == '__main__':
    print("\n" + "="*50)
    print("🌾 PADI SMART FARMING SYSTEM")
    print("="*50)
    print(f"📍 URL: http://127.0.0.1:5000")
    print(f"🌿 Leaf classes: {LEAF_CLASSES}")
    print(f"🌱 Soil classes: {SOIL_CLASSES}")
    print(f"📋 Total recommendations: {len(RECOMMENDATIONS)}")
    print(f"🔢 Soil model expects: {soil_scaler.n_features_in_} features")
    print("="*50)
    print("\n🚀 Starting server...\n")
    app.run(debug=True, host='0.0.0.0', port=5000)