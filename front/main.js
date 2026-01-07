/**
 * 地学数据三维可视化系统 - 主程序
 * 功能：
 * 1. Three.js场景初始化
 * 2. DEM地形可视化
 * 3. SEGY地震数据处理
 * 4. 三维曲面生成
 * 5. 交互控制
 */

// ==================== 全局变量 ====================
let scene, camera, renderer, controls;
let segyLoader, demVisualizer;
let currentSurface = null;
let currentSEGY2D = null;
let currentSEGY3D = null;
let currentDEM = null;

// ==================== DEM可视化器 ====================
class DEMVisualizer {
    constructor() {
        this.baseURL = 'http://localhost:5000';
        this.terrainTypes = ['mountain', 'valley', 'hills', 'crater', 'random'];
        this.currentTerrainData = null;
    }
    
    async loadDEM() {
    try {
        console.log('📡 加载DEM数据（安全模式）...');
        updateStatus('正在加载DEM数据...');
        
        // 使用安全的DEM API
        const response = await fetch(`${this.baseURL}/get_dem_safe`);
        
        if (!response.ok) {
            throw new Error(`HTTP错误 ${response.status}`);
        }
        
        const data = await response.json();
        console.log('✅ DEM数据加载成功（安全模式）');
        
        // 如果返回的是模拟数据，直接使用
        if (data.is_mock) {
            console.log('📊 使用模拟DEM数据');
        }
        
        this.currentTerrainData = data;
        return data;
        
    } catch (error) {
        console.error('❌ 加载DEM失败:', error);
        
        // 使用内置模拟数据
        console.log('🔄 使用内置模拟数据...');
        return this.loadMockDEM();
    }
}
    
    async loadMockDEM() {
        console.log('🔄 使用模拟DEM数据...');
        
        const size = 100;
        const data = [];
        
        for (let y = 0; y < size; y++) {
            const row = [];
            for (let x = 0; x < size; x++) {
                const nx = x / size * 4 * Math.PI;
                const ny = y / size * 4 * Math.PI;
                
                let elevation = 0;
                elevation += Math.sin(nx) * Math.cos(ny) * 0.4;
                elevation += Math.sin(nx * 0.5 + 0.5) * Math.cos(ny * 0.3) * 0.3;
                elevation += Math.sin(nx * 2) * 0.1;
                elevation += Math.cos(ny * 2) * 0.1;
                
                row.push(elevation);
            }
            data.push(row);
        }
        
        return {
            type: 'dem',
            data: data,
            is_mock: true,
            message: '模拟DEM数据'
        };
    }
    
    async generateTerrain(type = 'mountain', size = 100) {
        try {
            console.log(`🗻 生成 ${type} 地形...`);
            updateStatus(`正在生成 ${type} 地形...`);
            
            const response = await fetch(
                `${this.baseURL}/generate_terrain?type=${type}&size=${size}`
            );
            
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const data = await response.json();
            this.currentTerrainData = data;
            
            return data;
            
        } catch (error) {
            console.error('❌ 生成地形失败:', error);
            return null;
        }
    }
    
    visualizeDEM(data, options = {}) {
        console.log('🎨 可视化DEM数据...');
        
        if (!data || !data.data) {
            console.error('❌ 无效的DEM数据');
            return null;
        }
        
        const matrix = data.data;
        const rows = matrix.length;
        const cols = matrix[0].length;
        
        console.log(`📐 DEM尺寸: ${rows}×${cols} (${rows * cols}个点)`);
        
        // 移除旧的DEM
        this.removeExistingDEM();
        
        // 创建DEM网格
        const mesh = this.createDEMAsMesh(matrix, rows, cols, options);
        
        if (mesh) {
            currentDEM = mesh;
            updateStatus(`✅ DEM地形创建完成: ${rows}×${cols}`);
        }
        
        return mesh;
    }
    
    removeExistingDEM() {
    console.log('🗑️ 移除旧的DEM对象...');
    
    // 修复：使用正确的Three.js API
    const objectsToRemove = [];
    
    // 遍历场景中的所有对象
    for (let i = scene.children.length - 1; i >= 0; i--) {
        const obj = scene.children[i];
        
        // 通过名称匹配要移除的对象
        if (obj.name && (
            obj.name === 'dem_mesh' || 
            obj.name === 'dem_wireframe' ||
            obj.name.startsWith('contour_')
        )) {
            objectsToRemove.push(obj);
        }
    }
    
    // 移除找到的对象
    objectsToRemove.forEach(obj => {
        scene.remove(obj);
        
        // 释放内存
        if (obj.geometry) {
            obj.geometry.dispose();
        }
        
        if (obj.material) {
            if (Array.isArray(obj.material)) {
                obj.material.forEach(material => material.dispose());
            } else {
                obj.material.dispose();
            }
        }
        
        console.log(`✅ 移除对象: ${obj.name}`);
    });
    
    if (objectsToRemove.length > 0) {
        console.log(`🗑️ 共移除了 ${objectsToRemove.length} 个DEM相关对象`);
    }
}
    
    createDEMAsMesh(matrix, rows, cols, options) {
        console.log('🛠️ 创建DEM网格...');
        
        // 创建几何体
        const width = cols;
        const height = rows;
        const widthSegments = Math.min(cols - 1, 80);
        const heightSegments = Math.min(rows - 1, 80);
        
        const geometry = new THREE.PlaneGeometry(
            width, 
            height, 
            widthSegments, 
            heightSegments
        );
        
        // 应用高度数据
        const vertices = geometry.attributes.position.array;
        const vertexCount = vertices.length / 3;
        
        // 统计数据范围
        let min = Infinity, max = -Infinity;
        for (let i = 0; i < Math.min(rows * cols, 10000); i++) {
            const y = Math.floor(i / cols);
            const x = i % cols;
            if (y < rows && x < cols) {
                const val = matrix[y][x];
                min = Math.min(min, val);
                max = Math.max(max, val);
            }
        }
        
        const range = max - min || 1;
        const heightScale = options.heightScale || 20;
        
        console.log(`📊 高度范围: ${min.toFixed(3)} - ${max.toFixed(3)}`);
        console.log(`📏 高度缩放: ${heightScale}`);
        
        // 应用高度到顶点
        for (let i = 0; i < vertices.length; i += 3) {
            const vertexIndex = i / 3;
            const gridX = Math.floor((vertexIndex % (widthSegments + 1)) * (cols / (widthSegments + 1)));
            const gridY = Math.floor((vertexIndex / (widthSegments + 1)) * (rows / (heightSegments + 1)));
            
            if (gridY < rows && gridX < cols) {
                const elevation = matrix[gridY][gridX] || 0;
                vertices[i + 2] = (elevation - min) / range * heightScale;
            }
        }
        
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
        
        // 创建地形材质
        const material = this.createTerrainMaterial(min, max, range);
        
        // 创建网格
        const mesh = new THREE.Mesh(geometry, material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(-width/2, 0, -height/2);
        mesh.name = 'dem_mesh';
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        
        scene.add(mesh);
        
        // 添加线框
        if (options.showWireframe !== false) {
            this.addWireframe(mesh);
        }
        
        // 调整相机
        this.adjustCameraForDEM(mesh);
        
        return mesh;
    }
    
    createTerrainMaterial(min, max, range) {
        // 获取颜色映射
        const colormap = document.getElementById('colormap').value;
        
        // 创建Canvas纹理
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 1;
        const ctx = canvas.getContext('2d');
        const gradient = ctx.createLinearGradient(0, 0, 256, 0);
        
        // 根据选择的颜色映射设置渐变
        if (colormap === 'terrain') {
            // 地形色：深绿->棕色->白色
            gradient.addColorStop(0, '#2d5016');
            gradient.addColorStop(0.3, '#3a7c29');
            gradient.addColorStop(0.5, '#8a9c6b');
            gradient.addColorStop(0.7, '#b38e5d');
            gradient.addColorStop(0.85, '#a0522d');
            gradient.addColorStop(1, '#ffffff');
        } else if (colormap === 'viridis') {
            // Viridis色
            gradient.addColorStop(0, '#440154');
            gradient.addColorStop(0.25, '#3b528b');
            gradient.addColorStop(0.5, '#21918c');
            gradient.addColorStop(0.75, '#5ec962');
            gradient.addColorStop(1, '#fde725');
        } else if (colormap === 'jet') {
            // Jet色
            gradient.addColorStop(0, '#00008f');
            gradient.addColorStop(0.25, '#0000ff');
            gradient.addColorStop(0.5, '#00ffff');
            gradient.addColorStop(0.75, '#ffff00');
            gradient.addColorStop(1, '#ff0000');
        } else if (colormap === 'hot') {
            // Hot色
            gradient.addColorStop(0, '#000000');
            gradient.addColorStop(0.3, '#ff0000');
            gradient.addColorStop(0.6, '#ffff00');
            gradient.addColorStop(1, '#ffffff');
        } else {
            // Cool色
            gradient.addColorStop(0, '#00ffff');
            gradient.addColorStop(1, '#ff00ff');
        }
        
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 256, 1);
        
        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        
        return new THREE.MeshPhongMaterial({
            map: texture,
            shininess: 30,
            flatShading: false,
            side: THREE.DoubleSide
        });
    }
    
    addWireframe(mesh) {
        const wireframe = new THREE.WireframeGeometry(mesh.geometry);
        const lineMaterial = new THREE.LineBasicMaterial({ 
            color: 0x000000, 
            linewidth: 1,
            transparent: true,
            opacity: 0.3
        });
        const wireframeMesh = new THREE.LineSegments(wireframe, lineMaterial);
        wireframeMesh.rotation.x = -Math.PI / 2;
        wireframeMesh.position.copy(mesh.position);
        wireframeMesh.position.y += 0.1;
        wireframeMesh.name = 'dem_wireframe';
        
        scene.add(wireframeMesh);
    }
    
    adjustCameraForDEM(mesh) {
        const box = new THREE.Box3().setFromObject(mesh);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        
        const maxDim = Math.max(size.x, size.y, size.z);
        camera.position.set(
            center.x,
            center.y + maxDim * 1.5,
            center.z + maxDim * 1.5
        );
        camera.lookAt(center);
        
        controls.target.copy(center);
        controls.update();
    }
    
    addContourLines(mesh, interval = 0.1) {
        console.log('📈 添加等高线...');
        
        for (let i = 0; i < 5; i++) {
            const planeGeometry = new THREE.PlaneGeometry(
                mesh.geometry.parameters.width, 
                mesh.geometry.parameters.height
            );
            const planeMaterial = new THREE.MeshBasicMaterial({
                color: 0xff0000,
                transparent: true,
                opacity: 0.1,
                side: THREE.DoubleSide
            });
            
            const plane = new THREE.Mesh(planeGeometry, planeMaterial);
            plane.rotation.x = -Math.PI / 2;
            plane.position.copy(mesh.position);
            plane.position.y = i * interval * 10;
            plane.name = `contour_${i}`;
            
            scene.add(plane);
        }
        
        updateStatus('✅ 等高线已添加');
    }
    
    toggleWireframe() {
        const wireframe = scene.getObjectByName('dem_wireframe');
        if (wireframe) {
            wireframe.visible = !wireframe.visible;
            updateStatus(`线框${wireframe.visible ? '显示' : '隐藏'}`);
        }
    }
}

// ==================== SEGY加载器 ====================
class SEGYLoader {
    constructor() {
        console.log('🔄 SEGYLoader初始化');
        this.baseURL = 'http://localhost:5000';
        this.isLoading = false;
    }

    async loadSEGY2D() {
        try {
            console.log('📡 加载SEGY 2D数据...');
            updateStatus('正在加载SEGY 2D数据...');
            
            const response = await fetch(`${this.baseURL}/get_segy_2d_safe`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const data = await response.json();
            console.log('✅ SEGY 2D数据:', data);
            
            return data;
        } catch (error) {
            console.error('❌ 加载SEGY 2D失败:', error);
            
            // 使用本地测试数据
            console.log('🔄 使用本地测试数据...');
            return this.createTestData();
        }
    }
    
    async loadSEGY3D() {
        try {
            console.log('📡 加载SEGY 3D数据...');
            updateStatus('正在加载SEGY 3D数据...');
            
            const response = await fetch(`${this.baseURL}/get_segy_3d`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const data = await response.json();
            console.log('✅ SEGY 3D数据:', data);
            
            return data;
        } catch (error) {
            console.error('❌ 加载SEGY 3D失败:', error);
            return null;
        }
    }
    
    createTestData() {
        console.log('🔄 生成本地测试数据...');
        
        const rows = 80;
        const cols = 80;
        const testData = [];
        
        for (let y = 0; y < rows; y++) {
            const row = [];
            for (let x = 0; x < cols; x++) {
                const nx = x / cols * 4 * Math.PI;
                const ny = y / rows * 4 * Math.PI;
                const value = Math.sin(nx) * Math.cos(ny) * 2;
                row.push(value);
            }
            testData.push(row);
        }
        
        return {
            type: '2d_profile',
            data: testData,
            shape: [rows, cols],
            message: '本地测试数据'
        };
    }
}

// ==================== 可视化函数 ====================

function visualizeSEGY2D(data) {
    console.log('🎨 可视化SEGY 2D数据...');
    
    if (!data || !data.data) {
        console.error('❌ 无效的数据格式');
        updateStatus('错误：无效数据格式');
        return;
    }
    
    const matrix = data.data;
    const rows = matrix.length;
    const cols = matrix[0].length;
    const totalPoints = rows * cols;
    
    console.log(`📐 数据尺寸: ${rows}×${cols} = ${totalPoints}个点`);
    
    // 移除旧的SEGY数据
    removeExistingSEGY();
    
    // 根据显示模式选择可视化方式
    const vizMode = document.getElementById('segyVizMode').value;
    
    switch(vizMode) {
        case 'mesh':
            visualizeAsMesh(matrix, rows, cols);
            break;
        case 'points':
            visualizeAsPoints(matrix, rows, cols);
            break;
        case 'texture':
            visualizeAsTexture(matrix, rows, cols);
            break;
        default:
            visualizeAsMesh(matrix, rows, cols);
    }
    
    updateStatus(`✅ SEGY 2D数据已显示 (${rows}×${cols})`);
}

function removeExistingSEGY() {
    // 移除SEGY 2D对象
    ['segy2d_mesh', 'segy2d_points', 'segy2d_texture'].forEach(name => {
        const obj = scene.getObjectByName(name);
        if (obj) {
            scene.remove(obj);
            disposeObject(obj);
        }
    });
    
    // 移除SEGY 3D对象
    const segy3d = scene.getObjectByName('segy3d');
    if (segy3d) {
        scene.remove(segy3d);
        disposeObject(segy3d);
    }
}

function disposeObject(obj) {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
        if (Array.isArray(obj.material)) {
            obj.material.forEach(m => m.dispose());
        } else {
            obj.material.dispose();
        }
    }
}

function visualizeAsMesh(matrix, rows, cols) {
    console.log('🔄 创建网格可视化...');
    
    // 创建几何体（简化）
    const widthSegments = Math.min(cols - 1, 50);
    const heightSegments = Math.min(rows - 1, 50);
    
    const geometry = new THREE.PlaneGeometry(
        cols * 0.1,
        rows * 0.1,
        widthSegments,
        heightSegments
    );
    
    // 应用高度
    const vertices = geometry.attributes.position.array;
    
    for (let i = 0; i < vertices.length; i += 3) {
        const vertexIndex = i / 3;
        const x = Math.floor((vertexIndex % (widthSegments + 1)) * (cols / (widthSegments + 1)));
        const y = Math.floor((vertexIndex / (widthSegments + 1)) * (rows / (heightSegments + 1)));
        
        if (y < rows && x < cols) {
            const val = matrix[y][x] || 0;
            vertices[i + 2] = val * 5;
        }
    }
    
    geometry.computeVertexNormals();
    
    const material = new THREE.MeshPhongMaterial({
        color: 0x3498db,
        wireframe: false,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7
    });
    
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 2;
    mesh.name = 'segy2d_mesh';
    
    scene.add(mesh);
}

function visualizeAsPoints(matrix, rows, cols) {
    console.log('🔄 创建点云可视化...');
    
    const geometry = new THREE.BufferGeometry();
    const vertices = [];
    const colors = [];
    
    // 采样以减少点数
    const step = Math.max(1, Math.floor(Math.sqrt(rows * cols) / 50));
    
    for (let y = 0; y < rows; y += step) {
        for (let x = 0; x < cols; x += step) {
            const val = matrix[y][x] || 0;
            
            vertices.push(x * 0.1 - cols * 0.05);
            vertices.push(val * 5);
            vertices.push(y * 0.1 - rows * 0.05);
            
            // 根据值设置颜色
            const t = (val + 1) / 2;
            colors.push(t);
            colors.push(1 - t);
            colors.push(0.5);
        }
    }
    
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    
    const material = new THREE.PointsMaterial({
        size: 1.5,
        vertexColors: true,
        transparent: true,
        opacity: 0.8
    });
    
    const points = new THREE.Points(geometry, material);
    points.name = 'segy2d_points';
    points.position.y = 2;
    
    scene.add(points);
}

function visualizeAsTexture(matrix, rows, cols) {
    console.log('🔄 创建纹理可视化...');
    
    const canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext('2d');
    const imageData = ctx.createImageData(cols, rows);
    
    // 统计数据范围
    let min = Infinity, max = -Infinity;
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const val = matrix[y][x];
            min = Math.min(min, val);
            max = Math.max(max, val);
        }
    }
    const range = max - min || 1;
    
    // 填充图像数据
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const val = matrix[y][x] || 0;
            const t = (val - min) / range;
            
            const idx = (y * cols + x) * 4;
            
            // 使用热图颜色
            imageData.data[idx] = Math.floor(t * 255);
            imageData.data[idx + 1] = Math.floor((1 - t) * 128);
            imageData.data[idx + 2] = Math.floor(t * 128);
            imageData.data[idx + 3] = 255;
        }
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    
    const geometry = new THREE.PlaneGeometry(cols * 0.1, rows * 0.1);
    const material = new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.DoubleSide
    });
    
    const plane = new THREE.Mesh(geometry, material);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 2;
    plane.name = 'segy2d_texture';
    
    scene.add(plane);
}

function visualizeSEGY3D(data) {
    console.log('🎨 可视化SEGY 3D数据...');
    
    if (!data || !data.data) {
        console.error('❌ 无效的3D数据格式');
        return;
    }
    
    // 移除旧的SEGY 3D
    const oldSEGY3D = scene.getObjectByName('segy3d');
    if (oldSEGY3D) scene.remove(oldSEGY3D);
    
    // 创建简单的3D表示
    const geometry = new THREE.BoxGeometry(3, 3, 3);
    const material = new THREE.MeshPhongMaterial({
        color: 0x9b59b6,
        transparent: true,
        opacity: 0.7,
        wireframe: true
    });
    
    const cube = new THREE.Mesh(geometry, material);
    cube.position.set(0, 5, 0);
    cube.name = 'segy3d';
    
    scene.add(cube);
    
    updateStatus('✅ SEGY 3D体数据已显示');
}

// ==================== 示例曲面函数 ====================

function createSampleSurface() {
    console.log('🔄 创建示例曲面...');
    
    // 移除旧的曲面
    if (currentSurface) {
        scene.remove(currentSurface);
        currentSurface = null;
    }
    
    // 创建波浪曲面
    const geometry = new THREE.ParametricGeometry((u, v, target) => {
        const x = u * 20 - 10;
        const y = v * 20 - 10;
        const z = Math.sin(Math.sqrt(x*x + y*y) * 0.3) * 2;
        target.set(x, z, y);
    }, 50, 50);
    
    geometry.computeVertexNormals();
    
    const material = new THREE.MeshPhongMaterial({
        color: 0x00a8ff,
        wireframe: false,
        shininess: 100,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8
    });
    
    const surface = new THREE.Mesh(geometry, material);
    surface.position.y = 1;
    surface.name = 'sampleSurface';
    
    scene.add(surface);
    currentSurface = surface;
    
    updateStatus('✅ 示例曲面已创建');
}

function clearSurface() {
    if (currentSurface) {
        scene.remove(currentSurface);
        currentSurface = null;
        updateStatus('✅ 曲面已清除');
    }
}

// ==================== 事件监听器 ====================

function setupEventListeners() {
    console.log('🔧 设置事件监听器...');
    
    // 基础控制
    document.getElementById('resetView').addEventListener('click', function() {
        camera.position.set(15, 15, 15);
        camera.lookAt(0, 0, 0);
        controls.reset();
        updateStatus('✅ 视图已重置');
    });
    
    document.getElementById('toggleAxes').addEventListener('click', function() {
        const axes = scene.getObjectByName('axesHelper');
        if (axes) {
            axes.visible = !axes.visible;
            updateStatus(`坐标轴${axes.visible ? '显示' : '隐藏'}`);
        }
    });
    
    document.getElementById('toggleGrid').addEventListener('click', function() {
        const grid = scene.getObjectByName('gridHelper');
        if (grid) {
            grid.visible = !grid.visible;
            updateStatus(`网格${grid.visible ? '显示' : '隐藏'}`);
        }
    });
    
    // 曲面控制
    document.getElementById('loadSurface').addEventListener('click', createSampleSurface);
    document.getElementById('clearSurface').addEventListener('click', clearSurface);
    
    // DEM控制
    document.getElementById('loadDEM').addEventListener('click', async function() {
        console.log('🗻 加载DEM地形...');
        updateStatus('正在加载DEM地形...');
        
        const data = await demVisualizer.loadDEM();
        if (data) {
            const heightScale = parseInt(document.getElementById('heightScale').value);
            demVisualizer.visualizeDEM(data, { heightScale: heightScale });
            updateStatus('✅ DEM地形加载完成');
        }
    });
    
    document.getElementById('generateTerrain').addEventListener('click', async function() {
        const terrainType = document.getElementById('terrainType').value;
        console.log(`🗻 生成${terrainType}地形...`);
        
        const data = await demVisualizer.generateTerrain(terrainType, 150);
        if (data) {
            const heightScale = parseInt(document.getElementById('heightScale').value);
            demVisualizer.visualizeDEM(data, { heightScale: heightScale });
            updateStatus(`✅ ${terrainType}地形已生成`);
        }
    });
    
    document.getElementById('addContour').addEventListener('click', function() {
        const demMesh = scene.getObjectByName('dem_mesh');
        if (demMesh) {
            demVisualizer.addContourLines(demMesh, 0.1);
        }
    });
    
    document.getElementById('toggleWireframe').addEventListener('click', function() {
        demVisualizer.toggleWireframe();
    });
    
    document.getElementById('heightScale').addEventListener('input', function(e) {
        document.getElementById('heightValue').textContent = e.target.value;
        
        // 实时更新DEM高度
        const demMesh = scene.getObjectByName('dem_mesh');
        if (demMesh && demVisualizer.currentTerrainData) {
            const heightScale = parseInt(e.target.value);
            demVisualizer.visualizeDEM(demVisualizer.currentTerrainData, { 
                heightScale: heightScale,
                showWireframe: false 
            });
        }
    });
    
    // SEGY控制
    document.getElementById('loadSEGY2D').addEventListener('click', async function() {
        console.log('📡 加载SEGY 2D数据...');
        
        if (!segyLoader) {
            updateStatus('❌ SEGYLoader未初始化');
            return;
        }
        
        const data = await segyLoader.loadSEGY2D();
        if (data) {
            visualizeSEGY2D(data);
        }
    });
    
    document.getElementById('loadSEGY3D').addEventListener('click', async function() {
        console.log('📡 加载SEGY 3D数据...');
        
        if (!segyLoader) {
            updateStatus('❌ SEGYLoader未初始化');
            return;
        }
        
        const data = await segyLoader.loadSEGY3D();
        if (data) {
            visualizeSEGY3D(data);
        }
    });
    
    document.getElementById('clearSEGY').addEventListener('click', function() {
        removeExistingSEGY();
        updateStatus('✅ SEGY数据已清除');
    });
    
    // 颜色控制
    document.getElementById('updateColors').addEventListener('click', function() {
        const demMesh = scene.getObjectByName('dem_mesh');
        if (demMesh && demVisualizer.currentTerrainData) {
            demVisualizer.visualizeDEM(demVisualizer.currentTerrainData, { 
                showWireframe: false 
            });
            updateStatus('✅ 颜色映射已更新');
        }
    });
    
    // 窗口大小变化
    window.addEventListener('resize', onWindowResize);
}

// ==================== 核心Three.js函数 ====================

function initThreeJS() {
    console.log('🚀 初始化Three.js场景...');
    
    if (typeof THREE === 'undefined') {
        alert('❌ Three.js未加载！请检查网络连接。');
        return;
    }
    
    try {
        // 1. 创建场景
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0a0a1a);
        
        // 2. 获取容器
        const container = document.getElementById('webgl-container');
        const width = container.clientWidth;
        const height = container.clientHeight;
        
        // 3. 创建相机
        camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
        camera.position.set(15, 15, 15);
        camera.lookAt(0, 0, 0);
        
        // 4. 创建渲染器
        renderer = new THREE.WebGLRenderer({ 
            antialias: true,
            alpha: true 
        });
        renderer.setSize(width, height);
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.shadowMap.enabled = true;
        container.appendChild(renderer.domElement);
        
        // 5. 添加光源
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        scene.add(ambientLight);
        
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(20, 30, 20);
        directionalLight.castShadow = true;
        scene.add(directionalLight);
        
        // 6. 添加坐标轴
        const axesHelper = new THREE.AxesHelper(10);
        axesHelper.name = 'axesHelper';
        scene.add(axesHelper);
        
        // 7. 添加网格
        const gridHelper = new THREE.GridHelper(30, 30, 0x444444, 0x222222);
        gridHelper.position.y = -0.1;
        gridHelper.name = 'gridHelper';
        scene.add(gridHelper);
        
        // 8. 添加测试对象
        addTestObjects();
        
        // 9. 添加控制器
        controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;
        controls.minDistance = 5;
        controls.maxDistance = 100;
        
        // 10. 初始化工具
        segyLoader = new SEGYLoader();
        demVisualizer = new DEMVisualizer();
        
        // 11. 设置事件监听
        setupEventListeners();
        
        // 12. 开始动画循环
        animate();
        
        // 13. 创建性能监控和调试面板
        setupPerformanceMonitor();
        createDebugPanel();
        
        console.log('✅ Three.js初始化完成！');
        updateStatus('✅ 三维可视化系统已就绪');
        
    } catch (error) {
        console.error('❌ 初始化失败:', error);
        updateStatus('❌ 初始化失败: ' + error.message);
    }
}

function addTestObjects() {
    console.log('➕ 添加测试对象...');
    
    // 添加中心参考球
    const sphereGeometry = new THREE.SphereGeometry(0.5, 16, 16);
    const sphereMaterial = new THREE.MeshPhongMaterial({ 
        color: 0xff0000,
        transparent: true,
        opacity: 0.7
    });
    const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
    sphere.position.set(0, 0, 0);
    sphere.name = 'centerSphere';
    scene.add(sphere);
}

function onWindowResize() {
    const container = document.getElementById('webgl-container');
    if (!container || !camera || !renderer) return;
    
    const width = container.clientWidth;
    const height = container.clientHeight;
    
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
}

function animate() {
    requestAnimationFrame(animate);
    if (controls) controls.update();
    if (renderer && scene && camera) {
        renderer.render(scene, camera);
    }
}

// ==================== 工具函数 ====================

function updateStatus(message) {
    const statusElement = document.getElementById('status');
    if (statusElement) {
        statusElement.textContent = message;
        console.log('📢 状态更新:', message);
    }
}

function setupPerformanceMonitor() {
    const monitorDiv = document.createElement('div');
    monitorDiv.id = 'performance-monitor';
    monitorDiv.style.cssText = `
        position: fixed;
        top: 10px;
        left: 10px;
        background: rgba(0,0,0,0.8);
        color: #fff;
        padding: 10px;
        border-radius: 5px;
        font-family: monospace;
        font-size: 11px;
        z-index: 9999;
        border: 1px solid #00a8ff;
        min-width: 200px;
    `;
    
    document.body.appendChild(monitorDiv);
    
    function updatePerformanceInfo() {
        let infoHTML = `<strong>📊 性能监控</strong><br>`;
        
        if (window.performance && window.performance.memory) {
            const mem = window.performance.memory;
            const usedMB = (mem.usedJSHeapSize / 1048576).toFixed(2);
            const totalMB = (mem.totalJSHeapSize / 1048576).toFixed(2);
            const limitMB = (mem.jsHeapSizeLimit / 1048576).toFixed(2);
            const usagePercent = ((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100).toFixed(1);
            
            infoHTML += `内存: ${usedMB}MB/${totalMB}MB<br>`;
            infoHTML += `限制: ${limitMB}MB (${usagePercent}%)<br>`;
        }
        
        if (renderer && renderer.info) {
            const info = renderer.info;
            infoHTML += `渲染调用: ${info.render.calls || 0}<br>`;
            infoHTML += `三角面片: ${info.render.triangles || 0}<br>`;
            infoHTML += `几何体: ${info.memory.geometries || 0}<br>`;
        }
        
        if (scene) {
            infoHTML += `场景对象: ${scene.children.length}<br>`;
        }
        
        monitorDiv.innerHTML = infoHTML;
    }
    
    setInterval(updatePerformanceInfo, 2000);
    updatePerformanceInfo();
}

function createDebugPanel() {
    const panel = document.createElement('div');
    panel.id = 'debug-panel';
    panel.style.cssText = `
        position: fixed;
        bottom: 10px;
        right: 10px;
        background: rgba(0,0,0,0.85);
        color: #0f0;
        padding: 15px;
        border-radius: 8px;
        font-family: 'Courier New', monospace;
        font-size: 12px;
        z-index: 10000;
        max-height: 300px;
        overflow-y: auto;
        width: 300px;
        border: 2px solid #00a8ff;
        box-shadow: 0 0 20px rgba(0,168,255,0.3);
    `;
    
    panel.innerHTML = `
        <h4 style="margin:0 0 10px 0;color:#00a8ff;text-align:center;">🐛 调试控制台</h4>
        <div id="debug-info" style="color:#fff;font-size:11px;margin:5px 0;"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:10px;">
            <button onclick="window.debugAddCube()" style="background:#e74c3c;color:white;border:none;padding:5px;border-radius:3px;">+立方体</button>
            <button onclick="window.debugAddSphere()" style="background:#2ecc71;color:white;border:none;padding:5px;border-radius:3px;">+球体</button>
            <button onclick="window.debugLogScene()" style="background:#3498db;color:white;border:none;padding:5px;border-radius:3px;">日志场景</button>
            <button onclick="window.debugTestBackend()" style="background:#9b59b6;color:white;border:none;padding:5px;border-radius:3px;">测试后端</button>
        </div>
    `;
    
    document.body.appendChild(panel);
    
    // 更新调试信息
    function updateDebugInfo() {
        const infoDiv = document.getElementById('debug-info');
        if (!infoDiv || !scene) return;
        
        const objects = scene.children;
        let meshCount = 0;
        
        objects.forEach(obj => {
            if (obj.isMesh) meshCount++;
        });
        
        infoDiv.innerHTML = `
            相机位置: X=${camera.position.x.toFixed(1)}, Y=${camera.position.y.toFixed(1)}, Z=${camera.position.z.toFixed(1)}<br>
            场景对象: ${objects.length}<br>
            网格对象: ${meshCount}<br>
            控制器状态: ${controls ? '已启用' : '未启用'}
        `;
    }
    
    // 全局调试函数
    window.debugAddCube = function() {
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshPhongMaterial({ 
            color: Math.random() * 0xffffff,
            transparent: true,
            opacity: 0.7
        });
        const cube = new THREE.Mesh(geometry, material);
        cube.position.set(
            (Math.random() - 0.5) * 10,
            Math.random() * 10 + 5,
            (Math.random() - 0.5) * 10
        );
        cube.name = 'debugCube_' + Date.now();
        scene.add(cube);
        updateStatus('调试立方体已添加');
    };
    
    window.debugAddSphere = function() {
        const geometry = new THREE.SphereGeometry(0.5, 16, 16);
        const material = new THREE.MeshPhongMaterial({ 
            color: Math.random() * 0xffffff,
            transparent: true,
            opacity: 0.7
        });
        const sphere = new THREE.Mesh(geometry, material);
        sphere.position.set(
            (Math.random() - 0.5) * 10,
            Math.random() * 10 + 5,
            (Math.random() - 0.5) * 10
        );
        sphere.name = 'debugSphere_' + Date.now();
        scene.add(sphere);
        updateStatus('调试球体已添加');
    };
    
    window.debugLogScene = function() {
        console.log('=== 场景对象详情 ===');
        scene.children.forEach((obj, i) => {
            console.log(`${i}: ${obj.name || '未命名'} [${obj.constructor.name}]`);
        });
        updateStatus('场景信息已输出到控制台');
    };
    
    window.debugTestBackend = async function() {
        try {
            updateStatus('测试后端连接...');
            const response = await fetch('http://localhost:5000/');
            const data = await response.json();
            console.log('后端响应:', data);
            updateStatus('✅ 后端连接正常');
        } catch (error) {
            updateStatus('❌ 后端连接失败');
        }
    };
    
    // 定期更新
    setInterval(updateDebugInfo, 1000);
    updateDebugInfo();
}

// ==================== 主程序入口 ====================

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', function() {
    console.log('📄 DOM加载完成，开始初始化...');
    updateStatus('正在初始化三维可视化系统...');
    
    // 延迟初始化，确保所有资源加载完成
    setTimeout(initThreeJS, 500);
});

// 导出全局变量供调试
window.app = {
    getScene: () => scene,
    getCamera: () => camera,
    getRenderer: () => renderer,
    getControls: () => controls,
    getSEGYLoader: () => segyLoader,
    getDEMVisualizer: () => demVisualizer
};

console.log('✅ main.js加载完成');