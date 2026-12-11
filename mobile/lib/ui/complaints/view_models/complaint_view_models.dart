import 'package:image_picker/image_picker.dart';

import '../../../data/repositories/booking_repository.dart';
import '../../../data/repositories/complaint_repository.dart';
import '../../../domain/models/record.dart';
import '../../core/async_view_model.dart';

class ComplaintListViewModel extends AsyncViewModel<List<RecordData>> {
  ComplaintListViewModel(this.repository);
  final ComplaintRepository repository;
  Future<bool> load() => run(repository.list);
}

class ComplaintDetailViewModel extends AsyncViewModel<RecordData> {
  ComplaintDetailViewModel(this.repository, this.id);
  final ComplaintRepository repository;
  final int id;
  Future<bool> load() => run(() => repository.get(id));
  Future<bool> update(bool confirm) => run(() async {
    await repository.action(id, confirm);
    return repository.get(id);
  });
}

class ComplaintFormViewModel extends AsyncViewModel<bool> {
  ComplaintFormViewModel(this.repository, this.bookings);
  final ComplaintRepository repository;
  final BookingRepository bookings;
  Future<List<RecordData>> activeLeases() => bookings.list(lease: 'active');
  Future<bool> save({
    required int booking,
    required String category,
    required String description,
    int? id,
    XFile? file,
  }) => run(() async {
    await repository.save(
      booking: booking,
      category: category,
      description: description,
      id: id,
      file: file,
    );
    return true;
  });
  Future<bool> delete(int id) => run(() async {
    await repository.delete(id);
    return true;
  });
}
