"""
PyTorch reconstruction & loader for Abs6187/isl-models
(Hierarchical Two-Stream Transformer: MobileNetV3 Visual + Multi-Scale 1D Pose).
"""

import pathlib
import pickle
import types
from typing import Any, Dict, List, Optional, Tuple

import timm
import torch
import torch.nn as nn


class _PositionalEncoding(nn.Module):
    def __init__(self, d_model: int = 256, max_len: int = 30):
        super().__init__()
        self.register_buffer("pe", torch.zeros(1, max_len, d_model))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.pe[:, : x.size(1), :]


class _VisualStream(nn.Module):
    def __init__(
        self,
        cnn_backbone: str = "mobilenetv3_large_100",
        feature_dim: int = 256,
        num_frames: int = 30,
        num_layers: int = 1,
        num_heads: int = 4,
        feedforward_dim: int = 512,
        dropout: float = 0.3,
    ):
        super().__init__()
        self.cnn = timm.create_model(cnn_backbone, pretrained=False, num_classes=0)
        self.feature_projection = nn.Sequential(
            nn.Identity(),
            nn.Identity(),
            nn.Linear(1280, feature_dim),
            nn.LayerNorm(feature_dim),
        )
        self.positional_encoding = _PositionalEncoding(feature_dim, max_len=num_frames)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=feature_dim,
            nhead=num_heads,
            dim_feedforward=feedforward_dim,
            dropout=dropout,
            batch_first=True,
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)

    def forward(self, frames: torch.Tensor) -> torch.Tensor:
        # frames: (B, T, C, H, W)
        b, t, c, h, w = frames.shape
        x = frames.view(b * t, c, h, w)
        feats = self.cnn(x)  # (B*T, 1280)
        proj = self.feature_projection(feats).view(b, t, -1)
        seq = self.positional_encoding(proj)
        encoded = self.transformer(seq)
        return encoded.mean(dim=1)  # (B, feature_dim)


class _MultiScalePoseBlock(nn.Module):
    def __init__(self, in_channels: int, out_channels: int):
        super().__init__()
        half = out_channels // 2
        self.branch_small = nn.Sequential(
            nn.Conv1d(in_channels, half, kernel_size=1),
            nn.BatchNorm1d(half),
            nn.GELU(),
            nn.Conv1d(half, half, kernel_size=3, padding=1),
            nn.BatchNorm1d(half),
            nn.GELU(),
        )
        self.branch_large = nn.Sequential(
            nn.Conv1d(in_channels, half, kernel_size=1),
            nn.BatchNorm1d(half),
            nn.GELU(),
            nn.Conv1d(half, half, kernel_size=7, padding=3, groups=half),
            nn.BatchNorm1d(half),
            nn.GELU(),
        )
        self.has_proj = in_channels != out_channels
        if self.has_proj:
            self.residual_proj = nn.Conv1d(in_channels, out_channels, kernel_size=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        res = self.residual_proj(x) if self.has_proj else x
        out = torch.cat([self.branch_small(x), self.branch_large(x)], dim=1)
        return out + res


class _PoseStream(nn.Module):
    def __init__(
        self,
        landmark_dims: int = 154,
        feature_dim: int = 256,
        num_frames: int = 30,
        num_layers: int = 1,
        num_heads: int = 4,
        feedforward_dim: int = 512,
        dropout: float = 0.3,
    ):
        super().__init__()
        self.input_projection = nn.Sequential(
            nn.Conv1d(landmark_dims, 128, kernel_size=1),
            nn.BatchNorm1d(128),
            nn.GELU(),
        )
        self.feature_extractor = nn.Sequential(
            _MultiScalePoseBlock(128, 128),
            _MultiScalePoseBlock(128, 256),
        )
        self.to_transformer = nn.Linear(256, feature_dim)
        self.positional_encoding = _PositionalEncoding(feature_dim, max_len=num_frames)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=feature_dim,
            nhead=num_heads,
            dim_feedforward=feedforward_dim,
            dropout=dropout,
            batch_first=True,
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)

    def forward(self, landmarks: torch.Tensor) -> torch.Tensor:
        # landmarks: (B, T, 154)
        x = landmarks.transpose(1, 2)  # (B, 154, T)
        x = self.input_projection(x)
        x = self.feature_extractor(x)  # (B, 256, T)
        x = x.transpose(1, 2)  # (B, T, 256)
        x = self.to_transformer(x)
        seq = self.positional_encoding(x)
        encoded = self.transformer(seq)
        return encoded.mean(dim=1)


class _GatedFusion(nn.Module):
    def __init__(self, dim: int = 256):
        super().__init__()
        self.visual_gate = nn.Sequential(nn.Linear(dim, dim), nn.Sigmoid())
        self.pose_gate = nn.Sequential(nn.Linear(dim, dim), nn.Sigmoid())
        self.fusion_layer = nn.Sequential(
            nn.Linear(dim, dim),
            nn.LayerNorm(dim),
            nn.GELU(),
        )

    def forward(self, visual_feat: torch.Tensor, pose_feat: torch.Tensor) -> torch.Tensor:
        vg = self.visual_gate(visual_feat) * visual_feat
        pg = self.pose_gate(pose_feat) * pose_feat
        return self.fusion_layer(vg + pg)


class HierarchicalTwoStreamTransformer(nn.Module):
    def __init__(
        self,
        num_classes: int,
        num_transformer_layers: int = 1,
        cnn_backbone: str = "mobilenetv3_large_100",
        num_frames: int = 30,
        landmark_dims: int = 154,
        feature_dim: int = 256,
        num_heads: int = 4,
        feedforward_dim: int = 512,
        dropout: float = 0.3,
    ):
        super().__init__()
        self.visual_stream = _VisualStream(
            cnn_backbone=cnn_backbone,
            feature_dim=feature_dim,
            num_frames=num_frames,
            num_layers=num_transformer_layers,
            num_heads=num_heads,
            feedforward_dim=feedforward_dim,
            dropout=dropout,
        )
        self.pose_stream = _PoseStream(
            landmark_dims=landmark_dims,
            feature_dim=feature_dim,
            num_frames=num_frames,
            num_layers=num_transformer_layers,
            num_heads=num_heads,
            feedforward_dim=feedforward_dim,
            dropout=dropout,
        )
        self.fusion = _GatedFusion(feature_dim)
        self.classifier = nn.Sequential(
            nn.Linear(feature_dim, 128),
            nn.LayerNorm(128),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(128, num_classes),
        )

    def forward(self, frames: torch.Tensor, landmarks: torch.Tensor) -> torch.Tensor:
        v_feat = self.visual_stream(frames)
        p_feat = self.pose_stream(landmarks)
        fused = self.fusion(v_feat, p_feat)
        return self.classifier(fused)


class _SafeDummyConfig:
    def __init__(self, *args, **kwargs):
        pass

    def __setstate__(self, state):
        if isinstance(state, dict):
            self.__dict__.update(state)


class _CheckpointUnpickler(pickle.Unpickler):
    def find_class(self, module: str, name: str) -> Any:
        if module.startswith("configs"):
            return type(name, (_SafeDummyConfig,), {})
        if module == "pathlib" and name == "PosixPath":
            return pathlib.PurePosixPath
        return super().find_class(module, name)


def load_isl_checkpoint(
    checkpoint_path: str,
    device: str = "cpu",
) -> Tuple[HierarchicalTwoStreamTransformer, List[str], Dict[str, Any]]:
    """
    Safely load an Abs6187/isl-models checkpoint on Windows/Linux with strict=True.
    Returns (eval_model, cleaned_class_names, metadata_dict).
    """
    pickle_shim = types.SimpleNamespace(
        __name__="safe_checkpoint_pickle",
        Unpickler=_CheckpointUnpickler,
        load=pickle.load,
    )
    ckpt = torch.load(
        checkpoint_path,
        map_location=device,
        weights_only=False,
        pickle_module=pickle_shim,
    )
    state_dict = ckpt["model_state_dict"]
    raw_classes: List[str] = ckpt.get("class_names", [])
    class_names = [str(c).strip() for c in raw_classes]

    # Infer transformer layer count directly from state_dict keys
    layer_indices = [
        int(k.split(".")[3])
        for k in state_dict.keys()
        if k.startswith("visual_stream.transformer.layers.")
    ]
    num_layers = (max(layer_indices) + 1) if layer_indices else 1
    num_classes = len(class_names) or int(state_dict["classifier.4.weight"].shape[0])

    model = HierarchicalTwoStreamTransformer(
        num_classes=num_classes,
        num_transformer_layers=num_layers,
    )
    model.load_state_dict(state_dict, strict=True)
    model.to(device)
    model.eval()

    meta = {
        "epoch": ckpt.get("epoch"),
        "best_val_acc": ckpt.get("best_val_acc"),
        "num_layers": num_layers,
        "num_classes": num_classes,
        "class_names": class_names,
    }
    return model, class_names, meta
