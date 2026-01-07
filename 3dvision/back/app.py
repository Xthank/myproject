from flask import Flask, jsonify, request
from flask_cors import CORS
import numpy as np
import os
import rasterio
from rasterio.transform import from_origin
import json

app = Flask(__name__)
CORS(app)  # 允许跨域

# ==================== 工具函数 ====================

def check_data_files():
    """检查数据文件目录"""
    data_dir = 'data'
    if not os.path.exists(data_dir):
        os.makedirs(data_dir)
        print(f"创建数据目录: {data_dir}")
    
    # DEM文件
    dem_file = os.path.join(data_dir, 'keshe.tif')
    
    # SEGY文件
    segy_file = os.path.join(data_dir, 'keshe.sgy')
    
    return dem_file, segy_file

def create_mock_segy(filename):
    """创建模拟SEGY数据文件"""
    print(f"创建模拟SEGY文件: {filename}")
    with open(filename, 'wb') as f:
        data = np.random.randn(100, 100).astype(np.float32)
        f.write(data.tobytes())

@app.route('/get_dem_safe', methods=['GET'])
def get_dem_safe():
    """返回安全的DEM数据（强制清理格式）"""
    try:
        dem_file, _ = check_data_files()
        
        # 总是返回模拟数据，避免格式问题
        print("⚠️ 使用模拟DEM数据避免格式问题")
        return jsonify(create_mock_dem_data())
        
    except Exception as e:
        print(f"错误: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "type": "dem",
            "data": [],
            "error": str(e),
            "message": "DEM数据加载失败，使用空数据"
        })

def normalize_dem_data(dem_array):
    """归一化DEM数据到0-1范围"""
    min_val = dem_array.min()
    max_val = dem_array.max()
    
    if max_val - min_val == 0:
        return np.zeros_like(dem_array)
    
    normalized = (dem_array - min_val) / (max_val - min_val)
    return normalized

def create_mock_dem_data():
    """创建模拟DEM数据"""
    print("创建模拟DEM数据...")
    
    # 创建地形数据
    size = 200
    x = np.linspace(-10, 10, size)
    y = np.linspace(-10, 10, size)
    X, Y = np.meshgrid(x, y)
    
    # 复杂地形：山脉 + 山谷
    Z1 = np.sin(0.5 * X) * np.cos(0.5 * Y) * 5
    Z2 = np.sin(0.2 * X + 0.3 * Y) * 3
    Z3 = np.exp(-0.01 * (X**2 + Y**2)) * 8
    Z4 = np.where((X > 2) & (X < 6) & (Y > -4) & (Y < 0), -3, 0)
    
    Z = Z1 + Z2 + Z3 + Z4
    
    # 添加噪声
    noise = np.random.randn(size, size) * 0.5
    Z += noise
    
    # 归一化
    Z_normalized = (Z - Z.min()) / (Z.max() - Z.min())
    
    # 降采样
    Z_downsampled = Z_normalized[::2, ::2]
    
    print(f"模拟DEM: {Z.shape} → {Z_downsampled.shape}")
    
    return {
        "type": "dem",
        "data": Z_downsampled.tolist(),
        "original_shape": Z.shape,
        "current_shape": Z_downsampled.shape,
        "bounds": {
            "left": -10,
            "right": 10,
            "bottom": -10,
            "top": 10
        },
        "min_elevation": float(Z.min()),
        "max_elevation": float(Z.max()),
        "mean_elevation": float(Z.mean()),
        "downsample_factor": 2,
        "is_mock": True,
        "message": "模拟DEM地形数据"
    }

# ==================== DEM相关API ====================

@app.route('/get_dem_data', methods=['GET'])
def get_dem_data():
    """读取DEM数据并返回（修复NaN问题）"""
    try:
        dem_file, _ = check_data_files()
        
        # 如果文件不存在，返回模拟数据
        if not os.path.exists(dem_file):
            print(f"DEM文件不存在，返回模拟数据: {dem_file}")
            return jsonify(create_mock_dem_data())
        
        # 使用rasterio读取真实DEM
        with rasterio.open(dem_file) as src:
            # 读取数据
            dem_array = src.read(1)
            
            print(f"DEM原始数据尺寸: {dem_array.shape}")
            print(f"高程范围: {dem_array.min():.2f} - {dem_array.max():.2f}")
            
            # 检查并修复数据中的NaN/Infinity值
            if np.any(np.isnan(dem_array)):
                print(f"警告: DEM数据包含 {np.sum(np.isnan(dem_array))} 个NaN值")
                dem_array = np.nan_to_num(dem_array, nan=0.0)
            
            if np.any(np.isinf(dem_array)):
                print(f"警告: DEM数据包含 {np.sum(np.isinf(dem_array))} 个Infinity值")
                dem_array = np.where(np.isinf(dem_array), 0, dem_array)
            
            # 确保数据类型
            dem_array = dem_array.astype(np.float32)
            
            # 降采样以提高性能
            downsampled = dem_array[::2, ::2]
            
            # 归一化处理
            normalized = normalize_dem_data(downsampled)
            
            # 将numpy数组转换为Python列表（确保可序列化）
            data_list = normalized.tolist()
            
            # 验证数据中没有NaN/Infinity
            data_json = json.dumps(data_list)
            print(f"JSON序列化成功，数据大小: {len(data_json)} 字符")
            
            return jsonify({
                "type": "dem",
                "data": data_list,
                "original_shape": dem_array.shape,
                "current_shape": downsampled.shape,
                "min_elevation": float(dem_array.min()),
                "max_elevation": float(dem_array.max()),
                "mean_elevation": float(dem_array.mean()),
                "downsample_factor": 2,
                "is_mock": False,
                "message": f"DEM数据 ({downsampled.shape[1]}×{downsampled.shape[0]})"
            })
            
    except Exception as e:
        print(f"读取DEM错误: {str(e)}")
        import traceback
        traceback.print_exc()
        return jsonify(create_mock_dem_data())

@app.route('/dem_info', methods=['GET'])
def dem_info():
    """返回DEM文件信息"""
    dem_file, _ = check_data_files()
    
    info = {
        "file_exists": os.path.exists(dem_file),
        "file_path": dem_file,
        "file_size": os.path.getsize(dem_file) if os.path.exists(dem_file) else 0,
        "supported_formats": [".tif", ".tiff", ".geotiff"],
        "tips": [
            "将DEM文件放置在data/目录下，命名为sample_dem.tif",
            "支持GeoTIFF格式",
            "如无DEM文件，系统会自动生成模拟数据"
        ]
    }
    
    return jsonify(info)

@app.route('/generate_terrain', methods=['GET'])
def generate_terrain():
    """生成指定类型的地形"""
    terrain_type = request.args.get('type', 'mountain')
    size = request.args.get('size', 100, type=int)
    
    # 生成基础网格
    x = np.linspace(-10, 10, size)
    y = np.linspace(-10, 10, size)
    X, Y = np.meshgrid(x, y)
    
    # 根据类型生成不同地形
    if terrain_type == 'mountain':
        # 山脉地形
        Z = np.sin(0.4 * X) * np.cos(0.4 * Y) * 4 + \
            np.exp(-0.02 * (X**2 + Y**2)) * 6
    elif terrain_type == 'valley':
        # 山谷地形
        Z = np.sin(0.3 * X) * 3 + \
            np.cos(0.3 * Y) * 2 - \
            np.exp(-0.01 * ((X-3)**2 + (Y+2)**2)) * 4
    elif terrain_type == 'hills':
        # 丘陵地形
        Z = np.sin(0.6 * X) * np.cos(0.6 * Y) * 2 + \
            np.sin(0.2 * X + 0.3 * Y) * 1.5
    elif terrain_type == 'crater':
        # 陨石坑
        Z = 8 - 10 * np.exp(-0.05 * (X**2 + Y**2))
    else:
        # 随机地形
        Z = np.random.randn(size, size) * 2
        # 平滑处理
        from scipy.ndimage import gaussian_filter
        Z = gaussian_filter(Z, sigma=2)
    
    # 归一化
    Z_normalized = (Z - Z.min()) / (Z.max() - Z.min())
    
    return jsonify({
        "type": terrain_type,
        "data": Z_normalized.tolist(),
        "size": size,
        "min": float(Z.min()),
        "max": float(Z.max()),
        "message": f"{terrain_type}地形 ({size}×{size})"
    })

# ==================== SEGY数据API ====================

@app.route('/get_segy_2d', methods=['GET'])
def get_segy_2d():
    """返回SEGY二维剖面数据（优化版本，防止内存溢出）"""
    try:
        # 获取参数
        downsample = request.args.get('downsample', 'true').lower() == 'true'
        factor = request.args.get('factor', 5, type=int)
        
        # 生成原始数据（降低数据量）
        size = 200
        x = np.linspace(-10, 10, size)
        y = np.linspace(-10, 10, size)
        X, Y = np.meshgrid(x, y)
        Z = np.sin(np.sqrt(X**2 + Y**2)) * np.exp(-0.1 * (X**2 + Y**2))
        
        data_to_send = Z
        
        if downsample and factor > 1:
            # 降采样处理
            Z_downsampled = Z[::factor, ::factor]
            data_to_send = Z_downsampled
            print(f"SEGY数据降采样: {Z.shape} → {Z_downsampled.shape} (因子: {factor})")
        
        # 限制数据大小
        max_size = 100
        if data_to_send.shape[0] > max_size or data_to_send.shape[1] > max_size:
            data_to_send = data_to_send[:max_size, :max_size]
            print(f"SEGY数据裁剪至: {data_to_send.shape}")
        
        return jsonify({
            "type": "2d_profile",
            "data": data_to_send.tolist(),
            "original_shape": Z.shape,
            "current_shape": data_to_send.shape,
            "downsample_factor": factor if downsample else 1,
            "max_size": max_size,
            "message": f"SEGY 2D剖面数据（{data_to_send.shape[0]}×{data_to_send.shape[1]}）"
        })
    except Exception as e:
        print(f"SEGY 2D错误: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route('/get_segy_2d_safe', methods=['GET'])
def get_segy_2d_safe():
    """返回安全的SEGY二维数据（极小尺寸，确保不崩溃）"""
    try:
        # 非常小的测试数据：50×50
        size = 50
        x = np.linspace(-10, 10, size)
        y = np.linspace(-10, 10, size)
        X, Y = np.meshgrid(x, y)
        Z = np.sin(np.sqrt(X**2 + Y**2)) * np.exp(-0.1 * (X**2 + Y**2))
        
        print(f"生成安全SEGY数据: {Z.shape}")
        
        return jsonify({
            "type": "2d_profile",
            "data": Z.tolist(),
            "shape": Z.shape,
            "message": "安全尺寸SEGY 2D数据（50×50）"
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/get_segy_2d_optimized', methods=['GET'])
def get_segy_2d_optimized():
    """优化版本：支持LOD（细节层次）"""
    try:
        factor = request.args.get('factor', 10, type=int)
        lod = request.args.get('lod', 'medium')
        
        # 根据LOD选择数据大小
        size_map = {
            'low': 100,
            'medium': 200,
            'high': 400
        }
        
        size = size_map.get(lod, 200)
        
        # 生成数据
        x = np.linspace(-10, 10, size)
        y = np.linspace(-10, 10, size)
        X, Y = np.meshgrid(x, y)
        Z = np.sin(np.sqrt(X**2 + Y**2)) * np.exp(-0.1 * (X**2 + Y**2))
        
        # 降采样
        if factor > 1:
            Z = Z[::factor, ::factor]
        
        print(f"优化SEGY数据 - LOD: {lod}, 原始: {size}×{size}, 结果: {Z.shape}")
        
        return jsonify({
            "data": Z.tolist(),
            "original_size": size,
            "current_shape": Z.shape,
            "factor": factor,
            "lod": lod,
            "message": f"优化SEGY 2D数据（LOD: {lod}）"
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/get_segy_3d', methods=['GET'])
def get_segy_3d():
    """返回SEGY三维体数据（模拟数据）"""
    try:
        # 生成模拟3D地震数据（保持小尺寸）
        x = np.linspace(-5, 5, 30)
        y = np.linspace(-5, 5, 30)
        z = np.linspace(-5, 5, 10)
        
        data = []
        for i in range(len(z)):
            X, Y = np.meshgrid(x, y)
            Z_layer = np.sin(0.5 * X + 0.3 * Y + 0.1 * i) * np.exp(-0.05 * (X**2 + Y**2))
            data.append(Z_layer.tolist())
        
        print(f"生成3D SEGY数据: {len(data)}层，每层{len(data[0])}×{len(data[0][0])}")
        
        return jsonify({
            "type": "3d_volume",
            "data": data,
            "shape": [len(x), len(y), len(z)],
            "message": "SEGY 3D体数据（优化尺寸）"
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ==================== 其他工具API ====================

@app.route('/test_memory', methods=['GET'])
def test_memory():
    """测试不同数据大小的内存使用"""
    size = request.args.get('size', 100, type=int)
    
    # 生成指定大小的测试数据
    x = np.linspace(-10, 10, size)
    y = np.linspace(-10, 10, size)
    X, Y = np.meshgrid(x, y)
    Z = np.sin(np.sqrt(X**2 + Y**2)) * np.exp(-0.1 * (X**2 + Y**2))
    
    # 计算数据量
    data_points = size * size
    memory_bytes = data_points * 4
    memory_mb = memory_bytes / (1024 * 1024)
    
    return jsonify({
        "size": size,
        "data_points": data_points,
        "memory_bytes": memory_bytes,
        "memory_mb": round(memory_mb, 2),
        "data_sample": Z[:5, :5].tolist(),
        "warning": f"注意：{size}×{size}数据约占用{round(memory_mb, 2)}MB内存"
    })

@app.route('/system_status', methods=['GET'])
def system_status():
    """系统状态检查"""
    dem_file, segy_file = check_data_files()
    
    return jsonify({
        "status": "running",
        "dem": {
            "exists": os.path.exists(dem_file),
            "path": dem_file
        },
        "segy": {
            "exists": os.path.exists(segy_file),
            "path": segy_file
        },
        "data_directory": "data/",
        "timestamp": np.datetime64('now').astype(str)
    })

@app.route('/create_sample_dem', methods=['GET'])
def create_sample_dem():
    """创建示例DEM文件"""
    try:
        dem_file, _ = check_data_files()
        
        # 创建地形数据
        size = 500
        x = np.linspace(-10000, 10000, size)
        y = np.linspace(-10000, 10000, size)
        X, Y = np.meshgrid(x, y)
        
        # 创建复杂地形
        elevation = 1000 + 500 * np.sin(X/2000) * np.cos(Y/2000)
        elevation += 800 * np.exp(-((X-3000)**2 + (Y-2000)**2) / (2*1500**2))
        elevation += 600 * np.exp(-((X+2000)**2 + (Y+3000)**2) / (2*1800**2))
        elevation -= 400 * np.exp(-((X-1000)**2 + (Y+4000)**2) / (2*2000**2))
        elevation += np.random.randn(size, size) * 20
        
        # 设置地理参考信息
        transform = from_origin(-10000, 10000, 40, 40)
        
        # 创建GeoTIFF文件
        with rasterio.open(
            dem_file,
            'w',
            driver='GTiff',
            height=size,
            width=size,
            count=1,
            dtype=elevation.dtype,
            crs='EPSG:4326',
            transform=transform
        ) as dst:
            dst.write(elevation, 1)
        
        return jsonify({
            "success": True,
            "message": f"示例DEM文件已创建: {dem_file}",
            "size": f"{size}×{size}",
            "elevation_range": f"{elevation.min():.1f} - {elevation.max():.1f} 米",
            "resolution": "40米/像素"
        })
        
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

# ==================== 主页和帮助 ====================

@app.route('/')
def home():
    """API主页"""
    return jsonify({
        "message": "地学数据三维可视化系统 - 后端API",
        "version": "2.0",
        "author": "课程设计项目组",
        "endpoints": {
            "系统状态": "/system_status",
            "API文档": "/",
            "DEM数据": {
                "加载DEM": "/get_dem_data",
                "DEM信息": "/dem_info",
                "生成地形": "/generate_terrain?type=mountain&size=100",
                "创建示例": "/create_sample_dem"
            },
            "SEGY数据": {
                "安全2D": "/get_segy_2d_safe",
                "优化2D": "/get_segy_2d_optimized?factor=10&lod=medium",
                "完整2D": "/get_segy_2d?downsample=true&factor=5",
                "3D体数据": "/get_segy_3d"
            },
            "工具": {
                "内存测试": "/test_memory?size=100",
                "系统状态": "/system_status"
            }
        },
        "usage_tips": [
            "前端加载2D数据时建议使用安全或优化版本",
            "DEM数据文件应放置在data/sample_dem.tif",
            "调整factor参数控制数据量",
            "使用LOD参数控制细节层次"
        ]
    })

@app.route('/health', methods=['GET'])
def health_check():
    """健康检查"""
    return jsonify({
        "status": "healthy",
        "service": "geo-3d-visualization-api",
        "timestamp": np.datetime64('now').astype(str)
    })

# ==================== 错误处理 ====================

@app.errorhandler(404)
def not_found(error):
    return jsonify({
        "error": "404 Not Found",
        "message": "请求的资源不存在",
        "suggestion": "访问 / 查看可用API"
    }), 404

@app.errorhandler(500)
def internal_error(error):
    return jsonify({
        "error": "500 Internal Server Error",
        "message": str(error) if app.debug else "服务器内部错误",
        "suggestion": "请检查数据文件或API参数"
    }), 500

# ==================== 主程序 ====================

if __name__ == '__main__':
    # 检查数据文件
    dem_file, segy_file = check_data_files()
    
    # 如果SEGY文件不存在，创建模拟文件
    if not os.path.exists(segy_file):
        create_mock_segy(segy_file)
    
    print("=" * 60)
    print("地学数据三维可视化系统 - 后端API")
    print("=" * 60)
    print(f"DEM文件: {dem_file} ({'存在' if os.path.exists(dem_file) else '不存在，将使用模拟数据'})")
    print(f"SEGY文件: {segy_file} ({'存在' if os.path.exists(segy_file) else '已创建模拟文件'})")
    print(f"API地址: http://localhost:5000/")
    print(f"DEM数据API: http://localhost:5000/get_dem_data")
    print(f"安全SEGY API: http://localhost:5000/get_segy_2d_safe")
    print("=" * 60)
    
    # 运行服务器
    app.run(debug=True, port=5000, host='0.0.0.0')