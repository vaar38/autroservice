from io import BytesIO
import re
from uuid import uuid4
import warnings

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from app import operations as op
from app import schemas as s
from app.config import UPLOAD_DIR
from app.db import get_db
from app.presenters import order_out
from app.security import get_current_user

router = APIRouter(prefix="/orders", tags=["Фото осмотра"])
MAX_BYTES = 5 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 20000000


def photo_path(name):
    if not name or not re.fullmatch(r"[a-f0-9]{32}\.jpg", name):
        raise HTTPException(404, "Фото не найдено")
    return UPLOAD_DIR / name


def prepare_photo(file):
    content = file.file.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "Изображение должно быть не больше 5 МБ")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content)) as image:
                if image.format not in {"JPEG", "PNG", "WEBP"}:
                    raise ValueError("format")
                image.load()
                normalized = ImageOps.exif_transpose(image).convert("RGB")
                normalized.thumbnail((2500, 2500))
                output = BytesIO()
                normalized.save(output, format="JPEG", quality=88)
                return output.getvalue()
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ):
        raise HTTPException(422, "Загрузите корректное изображение JPEG, PNG или WebP до 20 Мп")


def remove_old(name):
    if name:
        try:
            photo_path(name).unlink(missing_ok=True)
        except OSError:
            pass


@router.put("/{order_id}/photo", response_model=s.OrderOut)
def upload_photo(
    order_id: int,
    expected_version: int = Form(..., gt=0),
    file: UploadFile = File(...),
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    content = prepare_photo(file)
    order = op.get_order(db, order_id, user, lock=True)
    op.check_version(order, expected_version)
    if order.status in op.CLOSED:
        op.conflict("Закрытый заказ изменять нельзя")
    if user.role_code == "customer" and order.status != "requested":
        raise HTTPException(403, "После приёма фото осмотра меняют сотрудники")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    name = f"{uuid4().hex}.jpg"
    target = photo_path(name)
    old_name = order.inspection_photo_name
    try:
        with target.open("xb") as output:
            output.write(content)
        order.inspection_photo_name = name
        order.version += 1
        db.commit()
    except Exception:
        db.rollback()
        target.unlink(missing_ok=True)
        raise
    remove_old(old_name)
    return order_out(db, order, user)


@router.get("/{order_id}/photo", response_class=FileResponse)
def read_photo(order_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    order = op.get_order(db, order_id, user)
    target = photo_path(order.inspection_photo_name)
    if not target.is_file():
        raise HTTPException(404, "Фото не найдено")
    return FileResponse(
        target, media_type="image/jpeg", headers={"Cache-Control": "private, no-store"}
    )


@router.delete("/{order_id}/photo", response_model=s.OrderOut)
def delete_photo(
    order_id: int,
    data: s.OrderVersion,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.check_version(order, data.expected_version)
    if order.status in op.CLOSED:
        op.conflict("Закрытый заказ изменять нельзя")
    if user.role_code == "customer" and order.status != "requested":
        raise HTTPException(403, "После приёма фото осмотра меняют сотрудники")
    old_name = order.inspection_photo_name
    order.inspection_photo_name = None
    order.version += 1
    db.commit()
    remove_old(old_name)
    return order_out(db, order, user)
